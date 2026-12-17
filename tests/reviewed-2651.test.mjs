import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeFacts, hash } from '../scripts/facts.mjs';
import { supplementReviewedFacts } from '../scripts/reviewed-weekly.mjs';
import { compatibleAppSnapshot, publicEdition } from '../scripts/publication-bundle.mjs';
import { projectContent } from '../scripts/temporal.mjs';

test('2651 reviewed challenge keeps progress, ends Dec 22 and cannot reappear from a stale extraction', async () => {
  const now = Date.parse('2026-12-17T21:15:00Z');
  const stale = { section: 'challenge', entity: 'Win 5 Adversary Modes', offer: 'Win 5 Adversary Modes.',
    startsOn: '2026-12-17', endsOn: '2026-12-23', eligibility: 'all', platform: 'all',
    targetCount: 5, confidence: 'corroborated', itemId: 'weekly-objective-39',
    sources: [{ kind: 'gtabase', url: 'https://www.gtabase.com/gta-online/weekly-update-bonuses-discounts' }] };
  const monstro = { ...stale, itemId: 'monstro', section: 'free-vehicles', entity: 'Maibatsu MonstroCiti',
    offer: 'Free claim from Southern San Andreas Super Autos.', endsOn: '2027-01-06',
    windowPolicy: 'independent', targetCount: undefined };
  const old = await mergeFacts(null, [stale, monstro], now);
  const updated = await mergeFacts(old, supplementReviewedFacts(old, [stale, monstro], now), now);
  const live = projectContent(updated, now);
  live.revision = await hash(live);
  live.generatedAt = new Date(now).toISOString();
  const app = compatibleAppSnapshot(live);
  const items = (c, id) => c.sections.find(s => s.id === id).items;
  const [challenge] = items(app, 'challenge');
  assert.equal(items(app, 'challenge').length, 1);
  assert.equal(challenge.id, stale.itemId);
  assert.equal(challenge.targetCount, 5);
  assert.match(challenge.offer, /GTA\$200,000/);
  const article = publicEdition(live, now);
  const row = items(article, 'rewards').find(i => i.id === stale.itemId);
  assert.equal(row.endsOn, '2026-12-22');
  assert.equal(row.expiresAt, challenge.expiresAt);
  assert.equal(article.endsOn, '2026-12-23');
  assert.equal(items(article, 'rewards').find(i => i.id === 'monstro').endsOn, '2027-01-06');
  const cutoff = Date.parse('2026-12-23T00:00:00+01:00');
  const repeated = await mergeFacts(updated, supplementReviewedFacts(updated, [stale, monstro], cutoff), cutoff);
  assert.equal(items(projectContent(repeated, cutoff), 'challenge').length, 0);
});
