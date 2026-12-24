import { extractDateRange, stripTags } from './weekly-core.mjs';
import { validateFacts } from './facts.mjs';

// A rolling article with dated headings, grouped rates and lists of vehicles.
// Match only the known sections. Each row still needs a second source.
export function extractHoldToReset(doc) {
  const title = stripTags(doc.html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const period = extractDateRange(title, { publishedWeekId: doc.publishedOn });
  if (!period || period.startId !== doc.period?.startId || period.endId !== doc.period.endId ||
      doc.publishedOn < period.startId || doc.publishedOn > period.endId) {
    return { facts: [], rejected: [{ reason: 'edition_date_mismatch' }] };
  }
  const facts = [];
  function add(section, entity, offer, evidence, eligibility = 'all') {
    facts.push({ section, entity, offer, evidence, eligibility, platform: 'all',
      startsOn: period.startId, endsOn: period.endId, dateEvidence: period.quote });
  }
  const headings = doc.html.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[23]\b|$)/gi);
  let group;
  for (const [, level, heading, body] of headings) {
    const name = stripTags(heading);
    if (level === '2') group = name;
    const rows = [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m => stripTags(m[1]));
    const block = stripTags(body);
    if (name === 'Podium Vehicle' && rows.length === 1 && /Lucky Wheel.+chance to win/i.test(block)) {
      add('free-vehicles', rows[0], 'Podium vehicle: chance to win at the Lucky Wheel; winning is not guaranteed', block.split('Explore our')[0].trim());
    }
    if (name === 'Prize Ride Vehicle') {
      const match = /Win the (.+?) by completing this week's Prize Ride Challenge\s*:\s*How to Win:\s*Place Top (\d+) in the LS Car Meet Series for (\d+) days in a row/i.exec(block);
      if (match) add('free-vehicles', match[1], 'Place top ' + match[2] + ' in the LS Car Meet Series for ' + match[3] + ' days in a row to win the ' + match[1], match[0]);
    }
    if (name === 'Weekly FIB Priority File') {
      const file = /^(The [A-Za-z ]+ File)\b/.exec(block);
      if (file) add('other', file[1], 'Priority File', file[0]);
    }
    if (name === 'Time Trials') for (const row of rows) {
      const trial = /^(Time Trial|Premium Race)\s*:\s*([A-Za-z '’-]+)$/.exec(row);
      if (trial) add('other', trial[2], trial[1], row);
    }
    const bonus = group === 'Bonuses' && /^(\d+)X GTA\$( and RP)?$/i.exec(name);
    const discount = group === 'Discounts' && /^([1-9]\d?)% Off$/i.exec(name);
    if (bonus || discount) {
      const evidence = name + ' ' + block;
      if (evidence.length > 650 || /GTA\+|members only|enhanced|weekend/i.test(evidence)) continue;
      for (const row of rows) {
        const entity = row.replace(/ \([^()]+ livery\)$/i, '').replace(/ \(GTA\$ only\)$/i, '');
        if (/[():]/.test(entity)) continue;
        if (discount) add('discounts', entity, discount[1] + '% off', evidence);
        if (bonus) {
          const rp = bonus[2] && !/\(GTA\$ only\)$/i.test(row);
          add('bonuses', entity, bonus[1] + (rp ? 'X GTA$ & RP' : 'X GTA$'), evidence);
        }
      }
    }
    if (/^Gun Van Discounts for /i.test(name)) {
      const dates = extractDateRange(name, { publishedWeekId: doc.publishedOn });
      if (dates?.startId !== period.startId || dates.endId !== period.endId) continue;
      for (const row of rows) {
        const match = /^([A-Za-z][A-Za-z0-9'’ -]+): (FREE|-[1-9]\d?%)(?: \(GTA\+: (FREE|-[1-9]\d?%)\))?$/i.exec(row);
        if (!match || match[1] === 'All Types') continue;
        const offer = rate => rate === 'FREE' ? 'FREE' : rate.slice(1) + ' off at the Gun Van';
        add('gun-van', match[1], offer(match[2]), row.split(' (GTA+')[0]);
        if (match[3]) add('gun-van', match[1], offer(match[3]), row, 'gta-plus');
      }
    }
  }
  return validateFacts({ facts }, doc);
}
