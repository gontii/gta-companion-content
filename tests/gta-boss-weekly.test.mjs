import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGtaBossSource } from '../scripts/additional-sources.mjs';
import { SourceService } from '../scripts/source-service.mjs';
import { agreeSources } from '../scripts/facts.mjs';

const boss = `<meta property="article:published_time" content="2026-12-30T10:00Z">
  <main><h1>GTA Online Weekly Update – December 31, 2026</h1>
  <span data-testid="weekly-week-range">Week of December 30, 2026 to January 6, 2027</span>
  <section id="bonuses"><ul>
    <li><span data-testid="multiplier-seal">5X</span><span>Pizza Deliveries</span><span>GTA$ &amp; RP</span></li>
    <li><span data-testid="multiplier-seal">3X</span><span>Community Series</span><span>GTA$ &amp; RP</span></li>
  </ul></section>
  <li><div data-testid="weekly-discount-row"><img src="/vehicles/neon/photo.webp" alt="Pfister Neon">
    <a data-testid="weekly-discount-link">Neon</a>Sports · Pfister −30% $1,500,000 $1,050,000</div></li>
  <a data-testid="weekly-gun-van-row">Railgun −10% $730,000 $657,000
    <span data-testid="gta-plus-chip"><img alt="GTA+"> FREE</span></a>
  <a data-testid="weekly-gun-van-row">El Strickler −10% $695,000 $625,500</a></main>`;
const intel = `<meta property="article:published_time" content="2026-12-30T10:12Z">
  <article><h1>Event Week (December 30th-January 6th)</h1>
  <h3>Bonuses</h3><ul><li>5x GTA$ &amp; RP on Pizza Deliveries</li><li>2x GTA$ &amp; RP on Community Series</li></ul>
  <h3>Gun Van Contents</h3><ul><li>Railgun (10%, GTA+ FREE)</li></ul>
  <h3>Discounts</h3><ul><li>30% off Pfister Neon</li></ul></article>`;

async function read(html, anchor = intel, now = '2026-12-31T10:00Z') {
  const storage = new Map();
  storage.put = storage.set;
  const service = new SourceService(storage, {}, Date.parse(now));
  const { documents } = await service.websites([
    ['gtaboss', () => resolveGtaBossSource(async () => new Response(html))],
    ['intel', async () => ({ sourceUrl:'https://rockstarintel.com/weekly/', html:anchor })],
  ]);
  assert.equal(documents.length, 2);
  assert.deepEqual(agreeSources([documents[0]], false), []);
  return agreeSources(documents, false);
}

test('GTA Boss confirms exact prices and multipliers for the dated rotation across New Year', async () => {
  const facts = await read(boss);
  assert.ok(facts.every(f => f.startsOn === '2026-12-30' && f.endsOn === '2027-01-06' && f.sources.length === 2));
  assert.deepEqual(facts.map(f => [f.entity, f.offer, f.eligibility]), [
    ['Pizza Deliveries', '5X GTA$ & RP', 'all'],
    ['Railgun', '10% off at the Gun Van', 'all'],
    ['Railgun', 'FREE', 'gta-plus'],
    ['Pfister Neon', '30% off', 'all'],
  ]);
});

test('reject stale pages, inconsistent prices and missing membership labels', async () => {
  assert.deepEqual(await read(boss.replace('2026-12-30', '2026-12-23')), []);
  assert.deepEqual(await read(boss.replace('January 6, 2027', 'January 6, 2026')), []);
  const facts = await read(boss.replace('$1,050,000', '$1,100,000').replace('alt="GTA+"', 'alt=""'));
  assert.deepEqual(facts.map(f => f.entity), ['Pizza Deliveries']);
});

test('ordinary Thursday reset accepts only matching weeks, including the correct GTA$ and RP units', async () => {
  const page = boss.replace('2026-12-30', '2027-01-07')
    .replace('December 30, 2026 to January 6, 2027', 'January 7, 2027 to January 13, 2027');
  const weekly = intel.replace('2026-12-30', '2027-01-07')
    .replace('December 30th-January 6th', 'January 7-13, 2027');
  const now = '2027-01-07T11:00Z';
  assert.deepEqual(await read(page, intel, now), []);
  const facts = await read(page, weekly, now);
  assert.equal(facts.length, 4);
  assert.ok(facts.every(f => f.startsOn === '2027-01-07' && f.endsOn === '2027-01-13'));
  const cashOnly = await read(page.replace('GTA$ &amp; RP', 'GTA$'), weekly, now);
  assert.equal(cashOnly.some(f => f.section === 'bonuses'), false);
});
