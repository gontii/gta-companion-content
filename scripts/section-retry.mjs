import { MINUTE } from './temporal.mjs';

export function scheduleSources(now, planned, state) {
  // Weryfikacja publikacji nie może odsuwać zaplanowanego pobrania źródeł.
  let next = planned;
  if (state.pending && next.at > now + 15 * MINUTE)
    next = { ...planned, at: now + 15 * MINUTE, reason: 'Ponowienie pobrania źródeł' };
  const reset = Date.parse(state.expectedAt);
  if (!state.lastError && state.pending && state.sectionCoverage?.unresolved?.length && now >= reset) {
    for (const minute of [5, 10]) {
      const at = reset + minute * MINUTE;
      if (at > now && at < next.at) {
        next = { ...planned, at, reason: 'Uzupełnienie sekcji po resecie' };
        break;
      }
    }
  }
  const previous = state.nextCheck;
  return previous?.at > now && previous.at < next.at ? previous : next;
}
