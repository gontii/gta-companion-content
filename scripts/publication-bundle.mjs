import { holidayRotation, hasReviewedEditionSources } from './reviewed-weekly.mjs';
import { hash, validateSnapshot } from './facts.mjs';
import { parseWeeklyContent } from '../schemas/app-weekly-parser.mjs';
import { validatePublicWeekly, validatePublicPage, issueNumber, SECTIONS, PLATFORMS } from '../schemas/public-weekly.mjs';
import { localParts, addDays } from './temporal.mjs';
const sections = { bonuses: 'bonuses', challenge: 'rewards', 'free-vehicles': 'rewards', discounts: 'discounts', 'gun-van': 'rotations', other: 'events', 'gta-plus': 'gta-plus' };
const period = item => ({ startsOn: localParts(Date.parse(item.startsAt)).date,
  endsOn: addDays(localParts(Date.parse(item.expiresAt)).date, item.timingConfidence === 'confirmed' && localParts(Date.parse(item.expiresAt)).minutes > 0 ? 0 : -1) });
function hasPlatformEvidence(sources, weekId, now) {
  const holiday = holidayRotation(now);
  const platforms = new Set();
  for (const source of sources || []) {
    if (source.kind !== 'game-settings' || source.publishedOn !== (holiday?.startsOn || weekId)) continue;
    const match = /^https:\/\/api\.rdo\.gg\/tunables\/gta\/(ps5|xboxsx|pcrosalt)\/[A-F0-9]{40}\.json$/.exec(source.url);
    if (match) platforms.add(match[1]);
  }
  return platforms.size === 3;
}
// Older installed clients have a fixed citation-host allowlist. Keep the
// corroborating anchors in the app document and every source in the public one.
export function compatibleAppSnapshot(snapshot) {
  const hosts = new Set(['www.rockstargames.com', 'rockstarintel.com', 'www.gtabase.com', 'www.youtube.com']);
  const allowed = source => { try { return hosts.has(new URL(source.url).hostname); } catch { return false; } };
  const result = JSON.parse(JSON.stringify(snapshot, (key, value) =>
    key === 'sources' && Array.isArray(value) ? value.filter(allowed) : value));
  const editionSources = `https://gtacompanion.net/gta-online/weekly-update/${issueNumber(snapshot.weekId)}#sources`;
  for (const item of result.sections.flatMap(s => s.items)) {
    const original = snapshot.sections.flatMap(s => s.items).find(i => i.id === item.id);
    if (item.sources?.length) item.sourceUrl = item.sources[0].url;
    else if (original.sources?.length) {
      if (!hasPlatformEvidence(original.sources, snapshot.weekId, Date.parse(item.startsAt)) && !hasReviewedEditionSources(original, snapshot.weekId)) throw new Error('app_compatible_source_missing');
      // Installed clients can open our edition, where all immutable records are cited.
      item.sourceUrl = editionSources;
    }
  }
  if (result.sources?.length) result.sourceUrl = result.sources[0].url;
  else if (hasPlatformEvidence(snapshot.sources, snapshot.weekId, Date.parse(snapshot.generatedAt))) result.sourceUrl = editionSources;
  return result;
}
export function publicEdition(snapshot, now) {
  validateSnapshot(snapshot, { published: true });
  if (!parseWeeklyContent(compatibleAppSnapshot(snapshot))) throw new Error('app_parser_rejected');
  const sources = new Map();
  const rows = Object.fromEntries(Object.keys(SECTIONS).map(id => [id, []]));
  for (const section of snapshot.sections.filter(s => s.id !== 'dlc')) for (const item of section.items) {
    if (!sections[section.id]) throw new Error('public_section_unknown');
    const sourceIds = (item.sources || snapshot.sources || []).map(source => {
      const platform = { ps5: 'PS5', xboxsx: 'Xbox Series X|S', pcrosalt: 'PC Enhanced', ps4: 'PS4', xboxone: 'Xbox One', pcros: 'PC Legacy' }[source.url.split('/')[5]];
      const title = source.kind === 'game-settings' ? `GTA Online game settings (${platform}) via RDO.GG` :
        ({rockstar:'Rockstar Games Newswire',intel:'RockstarINTEL',gtabase:'GTABase',igta:'IGrandTheftAuto',gtaboss:'GTA Boss',holdtoreset:'Hold To Reset',reddit:'r/gtaonline'})[source.kind] || 'Source';
      if (!sources.has(source.url)) sources.set(source.url, { id: `ref-${sources.size + 1}`, title, url: source.url, verifiedAt: snapshot.generatedAt });
      return sources.get(source.url).id;
    });
    if (!sourceIds.length) throw new Error('public_item_source_missing');
    const gtaPlus = section.id === 'gta-plus' || item.eligibility === 'gta-plus';
    const target = gtaPlus ? 'gta-plus' : sections[section.id];
    const location = snapshot.locations?.find(l => l.itemIds?.includes(item.id));
    const access = location ? `${location.area}. ${location.note.split('\n\nThis week:')[0]}` :
      (item.offer || item.label.split(' — ').slice(1).join(' — ') || item.label);
    // Retain actual action/access conditions instead of a generic disclaimer.
    let requirements = `${gtaPlus ? 'Active GTA+ membership required. ' : ''}${access}`.replace(/\s+/g, ' ').trim();
    const event = snapshot.seasonalCashEvent;
    if (event && section.id === 'other' && /Halloween Weekly Challenges Completion Bonus/.test(item.label)) {
      const schedule = event.weeks.map((w, i) => `Week ${i + 1} (${w.startsOn}–${w.endsOn}): ${w.challenge}; ${w.reward} and ${w.outfit}.`).join(' ');
      requirements = `${event.summary}. Paid within 72 hours of completing all five; Payphone Hits is separate. ${schedule}`;
    }
    if (requirements.length > 700) throw new Error('public_requirements_too_long');
    for (const source of location?.sources || []) {
      if (!sources.has(source.url)) sources.set(source.url, { id: `ref-${sources.size + 1}`, title: source.kind === 'rockstar' ? 'Rockstar Games Newswire' : 'Source', url: source.url, verifiedAt: snapshot.generatedAt });
      sourceIds.push(sources.get(source.url).id);
    }
    rows[target].push({ id: item.id, name: (item.label.split(' — ')[0] || item.entity).slice(0, 150).trim(), status: 'confirmed',
      offer: item.label, requirements,
      ...period(item), ...(item.targetCount ? { targetCount: item.targetCount } : {}), startsAt: item.startsAt, expiresAt: item.expiresAt, claim: null, gtaPlus, sourceIds: [...new Set(sourceIds)] });
  }
  for (const [id, items] of Object.entries(rows)) {
    if (!items.length) items.push({ id: `pending-${id}`, name: `${SECTIONS[id]} details`, status: 'pending', offer: null, requirements: null,
      startsOn: null, endsOn: null, claim: null, gtaPlus: id === 'gta-plus', sourceIds: [] });
    // A populated category does not establish that unknown rotations or offers are absent.
    else if (id === 'rotations') {
      const missing = Array.isArray(snapshot.missingAreas) ? snapshot.missingAreas : null;
      const gunMissing = !missing || ['gun-van-stock', 'gun-van-discounts', 'gun-van-gta-plus'].some(area => missing.includes(area));
      if (gunMissing) items.push({ id: 'pending-gun-van-stock', name: missing ? `Missing: ${['gun-van-stock', 'gun-van-discounts', 'gun-van-gta-plus'].filter(area => missing.includes(area)).join(', ')}` : 'Other Gun Van stock and discounts', status: 'pending', offer: null, requirements: null, startsOn: null, endsOn: null, claim: null, gtaPlus: false, sourceIds: [] });
      const rewards = snapshot.sections.find(s => s.id === 'free-vehicles')?.items || [];
      const vehicleMissing = !missing || ['podium', 'prize-ride'].some(area => missing.includes(area));
      if (vehicleMissing && (!rewards.some(i => /podium|lucky wheel/i.test(i.label)) || !rewards.some(i => /prize ride|LS Car Meet/i.test(i.label)))) {
        items.push({ id: 'pending-prize-vehicles', name: missing ? `Missing: ${['podium', 'prize-ride'].filter(area => missing.includes(area)).join(', ')}` : 'Podium and Prize Ride requirements', status: 'pending', offer: null, requirements: null,
        startsOn: null, endsOn: null, claim: null, gtaPlus: false, sourceIds: [] });
      }
    }
  }
  const edition = { schemaVersion: 1, issue: issueNumber(snapshot.weekId), weekId: snapshot.weekId, startsOn: snapshot.weekId,
    endsOn: addDays(snapshot.weekId, 6), status: now >= Date.parse(snapshot.startsAt) ? 'active' : 'preview',
    verifiedAt: snapshot.generatedAt, confirmedAt: now >= Date.parse(snapshot.startsAt) ? snapshot.generatedAt : null,
    startsAt: snapshot.startsAt, expiresAt: snapshot.expiresAt, revision: snapshot.revision,
    platforms: PLATFORMS, sections: Object.entries(rows).map(([id, items]) => ({ id, items })), sources: [...sources.values()] };
  validatePublicWeekly(edition, now);
  const actual = edition.sections.flatMap(s => s.items).filter(i => i.status === 'confirmed');
  if (actual.length !== snapshot.sections.filter(s => s.id !== 'dlc').flatMap(s => s.items).length || actual.some(i => !snapshot.sections.filter(s => s.id !== 'dlc').flatMap(s => s.items).some(a => a.id === i.id && a.label === i.offer && a.startsAt === i.startsAt && a.expiresAt === i.expiresAt))) throw new Error('public_app_fact_mismatch');
  return edition;
}
export async function createBundle(snapshot, existingPage, now) {
  const edition = publicEdition(snapshot, now);
  if (existingPage) validatePublicPage(existingPage, now);
  const oldEditions = existingPage?.current ? [existingPage.current] : existingPage?.editions || (existingPage?.issue ? [existingPage] : []);
  const archive = [...(existingPage?.archive || []), ...oldEditions.filter(d => d.endsOn < edition.startsOn).map(({ issue, startsOn, endsOn }) => ({ issue, startsOn, endsOn }))];
  const page = { schemaVersion: 2, current: edition, archive: [...new Map(archive.map(e => [e.issue, e])).values()].sort((a,b) => b.startsOn.localeCompare(a.startsOn)) };
  validatePublicPage(page, now);
  const writes = [{ key: `weekly:public:${edition.issue}`, value: edition }, { key: 'weekly:latest', value: compatibleAppSnapshot(snapshot) }, { key: 'weekly:public', value: page }, { key: 'weekly:app:public', value: compatibleAppSnapshot(snapshot) }];
  const hashes = await Promise.all(writes.map(w => hash(w.value)));
  return { revision: snapshot.revision, weekId: snapshot.weekId, issue: edition.issue, preparedAt: snapshot.generatedAt,
    writes: writes.map((w,i) => ({ key: w.key, digest: hashes[i] })), values: writes.map(w => w.value) };
}
