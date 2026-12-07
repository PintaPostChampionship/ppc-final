/** Edición 3 de la PPC: la división Diamante se jugó ida y vuelta. */
const EDICION_3_ID = '3c57c9af-57b8-476c-9923-54d36d4f7b8a';

/** Cuántas veces se enfrenta cada par de jugadores en una división. */
export function matchesPerOpponent(tournamentId: string, divisionName: string): number {
  return tournamentId === EDICION_3_ID && divisionName === 'Diamante' ? 2 : 1;
}

/** Avance de partidos de una división (todos contra todos entre jugadores activos). */
export function matchProgress(activePlayers: number, played: number, perOpponent = 1) {
  const expected = activePlayers > 1 ? Math.round((activePlayers * (activePlayers - 1) / 2) * perOpponent) : 0;
  if (expected === 0) return { expected: 0, played: 0, percent: 0 };
  return { expected, played, percent: Math.min(100, Math.round((played / expected) * 100)) };
}
