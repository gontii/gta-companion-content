import test from 'node:test';
import assert from 'node:assert/strict';
import { SourceService, currentWeeklyWindow } from '../scripts/source-service.mjs';
import { resolveHoldToResetSource } from '../scripts/additional-sources.mjs';
import { agreeSources, hash, mergeFacts } from '../scripts/facts.mjs';
import { supplementReviewedFacts } from '../scripts/reviewed-weekly.mjs';
import { projectContent } from '../scripts/temporal.mjs';
import { createBundle } from '../scripts/publication-bundle.mjs';
import { inspectContentStatus } from '../scripts/content-health.mjs';
import { collectSectionEvidence, inspectSectionCoverage, stampCompleteness } from '../scripts/section-coverage.mjs';

const christmas = ['2026-12-23', 'December 23-29'];
const newYear = ['2026-12-30', 'December 30-January 6, 2027'];
const reset = Date.parse('2026-12-31T10:00:00Z');

async function articles(now, [date, title], modified = date) {
  const intel = '<meta property="article:published_time" content="'+date+'T12:00Z"><article>' +
    '<h1>GTA Online Event Week (' + title + ')</h1>' +
    '<h3>Podium Vehicle</h3><p>Spin the lucky wheel for a chance to win the Nagasaki Shinobi, a motorcycle.</p>' +
    '<p>Place top 4 in a LS Car Meet Race for 3 days in a row to unlock the Übermacht SC1 as the Prize Ride.</p>' +
    '<h3>Bonuses</h3><ul><li>5x GTA$ &amp; RP on Pizza Deliveries</li><li>3x GTA$ &amp; RP on Community Series</li></ul>' +
    '<h3>Gun Van Contents</h3><ul><li>Railgun (10%, GTA+ FREE)</li>' +
    '<li>Widowmaker (10%, GTA+ FREE)</li><li>Widowmaker (50%, GTA+ 50%)</li></ul>' +
    '<h3>Challenges</h3><p>December 30-January 6, 2027: Complete 10 Pizza Deliveries.</p></article>';
  const rolling = '<meta property="article:published_time" content="2020-02-01T12:00Z">' +
    '<meta property="article:modified_time" content="'+modified+'T12:00Z">' +
    '<h1>GTA Online Weekly Update: ' + title + '</h1>' +
    "<h2>Podium Vehicle</h2><p>Spin the Lucky Wheel for a chance to win this week's Podium Vehicle:</p>" +
    '<ul><li>Nagasaki Shinobi</li></ul>' +
    "<h2>Prize Ride Vehicle</h2><p>Win the Übermacht SC1 by completing this week's Prize Ride Challenge:</p>" +
    '<ul><li>How to Win: Place Top 4 in the LS Car Meet Series for 3 days in a row</li></ul>' +
    '<h2>Bonuses</h2><h3>5X GTA$ and RP</h3><ul><li>Pizza Deliveries</li><li>Community Series</li></ul>' +
    '<h3>Gun Van Discounts for ' + title + '</h3><ul><li>Railgun: -10% (GTA+: FREE)</li>' +
    '<li>Widowmaker: -50% (GTA+: -50%)</li></ul><h2>Stay Updated Weekly!</h2>';
  const storage = new Map();
  storage.put = storage.set;
  const service = new SourceService(storage, {}, now);
  const { documents } = await service.websites([
    ['intel', async () => ({ sourceUrl:'https://rockstarintel.com/weekly/', html:intel })],
    ['holdtoreset', () => resolveHoldToResetSource(async () => new Response(rolling))],
  ]);
  assert.equal(documents.length, 2);
  return documents;
}

test('dated headlines prevent next week’s preview and rolling edits from reviving old offers', async () => {
  const old = await articles(reset, christmas, '2026-12-30');
  assert.ok(old.every(d => !d.current && d.period.startId === christmas[0]));
  assert.deepEqual(agreeSources(old, false), []);
  const mixed = await articles(reset, newYear, '2026-12-23');
  assert.deepEqual(agreeSources(mixed, false), []);
  assert.equal(mixed[1].rejected[0].reason, 'edition_date_mismatch');
});

test('both holiday weeks require independent agreement, including prices and membership', async () => {
  for (const [at, dates, end] of [[reset - 7*86400000, christmas, '2026-12-29'], [reset, newYear, '2027-01-06']]) {
    const documents = await articles(at, dates);
    assert.deepEqual(agreeSources(documents.slice(1), false), []);
    const approved = agreeSources(documents, false);
    assert.deepEqual(approved.map(f => f.entity).sort(),
      ['Nagasaki Shinobi','Pizza Deliveries','Railgun','Railgun','Übermacht SC1'].sort());
    assert.ok(approved.every(f => f.sources.length === 2 && f.startsOn === dates[0] && f.endsOn === end));
    assert.equal(approved.find(f => f.eligibility === 'gta-plus').offer, 'FREE');
    const challenge = supplementReviewedFacts(null, approved, at).filter(f => f.section === 'challenge');
    assert.deepEqual(challenge.map(f => f.targetCount), [dates === christmas ? 5 : 10]);
  }
});

test('Dec 30 evidence survives a delayed source at the Dec 31 reset, both channels agree and coverage is real', async () => {
  const before = reset - 1000;
  assert.equal(currentWeeklyWindow(before).startsAt, '2026-12-24T10:00:00.000Z');
  const docs = await articles(before, newYear);
  const carry = { startsOn:'2026-12-17', endsOn:'2027-01-06', platform:'all', eligibility:'all', confidence:'official',
    sources:[{kind:'rockstar',url:'https://www.rockstargames.com/newswire/article/5175ak3855oa57/holiday'}] };
  const facts = [...agreeSources(docs, false),
    {...carry, section:'free-vehicles', entity:'Maibatsu MonstroCiti', offer:'FREE'},
    {...carry, section:'gta-plus', entity:'Karin Kuruma (Armored)', offer:'FREE', eligibility:'gta-plus'}];
  const old = await mergeFacts(null, supplementReviewedFacts(null, facts, before), before);
  assert.equal(old.weekId, '2026-12-24');
  const snap = projectContent(await mergeFacts(old, [], reset), reset);
  assert.equal(snap.weekId, '2026-12-31');
  const evidence = collectSectionEvidence(docs, snap.weekId, snap.weekId);
  const coverage = inspectSectionCoverage(snap, evidence, reset, snap.weekId, reset);
  assert.deepEqual(coverage.unresolved, []);
  assert.equal(coverage.resolvedAreas, 11);
  stampCompleteness(snap, coverage);
  snap.generatedAt = new Date(reset).toISOString();
  snap.revision = await hash(snap);
  const [article, app, page] = (await createBundle(snap, null, reset)).values;
  const receipt = {weekId:snap.weekId, verifiedAt:snap.generatedAt, verifiedRevision:snap.revision,
    sectionCoverage:{...coverage,revision:snap.revision}};
  const status = inspectContentStatus({app,page,article,receipt},reset+20*60000);
  assert.deepEqual(status.reasons, []);
  assert.equal(status.current, true);
  assert.equal(status.sectionCoverage.receiptCurrent, true);
  assert.equal(status.completenessAlarm, false);
  assert.equal(article.issue, '2653');
  assert.equal(article.sections.flatMap(s=>s.items).some(i=>i.status==='pending'), false);
  const after = Date.parse('2027-01-07T10:15Z');
  assert.equal(inspectContentStatus({app,page,article,receipt},after).alarm, true);
  assert.deepEqual(supplementReviewedFacts(null, [], after).filter(f => f.section !== 'gta-plus'), []);
});

test('the estimated changeover is continuous, independent gifts keep their own end time', () => {
  const change = Date.parse('2026-12-30T10:00:00Z');
  const current = at => supplementReviewedFacts(null, [], at);
  const old = current(change-1);
  assert.equal(old.find(f=>f.section==='challenge').targetCount, 5);
  assert.equal(old.some(f=>f.entity==='Holiday login gifts'), false);
  assert.equal(current(change).find(f=>f.section==='challenge').targetCount, 10);
  assert.equal(current(Date.parse('2027-01-07T09:59:59Z')).find(f=>f.section==='challenge').targetCount, 10);
  assert.equal(current(Date.parse('2027-01-07T10:00:00Z')).some(f=>f.section==='challenge'), false);
});
