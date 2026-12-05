// Historial de cambios y filtro de partidos del panel.
import type { Match } from '../types';

const TITLES: Record<string, string> = {
  add_registration: 'Inscribió a un jugador',
  move_registration: 'Movió a un jugador',
  remove_registration: 'Quitó a un jugador',
  set_registration_status: 'Cambió el estado de un jugador',
  add_organizer: 'Agregó un organizador',
  remove_organizer: 'Quitó un organizador',
  save_tournament: 'Guardó un torneo',
  save_division: 'Guardó una división',
  delete_division: 'Borró una división',
  set_registration_window: 'Cambió las inscripciones',
  create_bracket: 'Creó las llaves',
  swap_bracket_player: 'Cambió jugadores en las llaves',
  delete_bracket: 'Borró las llaves',
  edit_match_schedule: 'Cambió el horario de un partido',
  edit_match_result: 'Cambió el resultado de un partido',
};

type Names = {
  player: (id: string) => string;
  tournament: (id: string) => string;
  division: (id: string) => string;
};

/** Primer objeto útil: las filas pueden venir sueltas, en lista o anidadas. */
const pick = (value: any): Record<string, any> => {
  const v = Array.isArray(value) ? value[0] : value;
  return v?.registration ?? v ?? {};
};

export function describeLog(
  row: { action: string; before: unknown; after: unknown },
  names: Names,
): { title: string; detail: string } {
  const before = pick(row.before);
  const after = pick(row.after);
  const data = { ...before, ...after };
  const division =
    before.division_id && after.division_id && before.division_id !== after.division_id
      ? `${names.division(before.division_id)} → ${names.division(after.division_id)}`
      : data.division_id ? names.division(data.division_id) : '';
  const detail = [
    data.name,
    data.profile_id && names.player(data.profile_id),
    data.home_player_id && !Array.isArray(row.after) && !Array.isArray(row.before) &&
      `${names.player(data.home_player_id)} vs ${names.player(data.away_player_id)}`,
    data.tournament_id && names.tournament(data.tournament_id),
    division,
    row.action === 'set_registration_status' && (data.status === 'retired' ? 'retirado' : 'activo'),
  ].filter(Boolean).join(' · ');
  return { title: TITLES[row.action] ?? row.action, detail };
}

export type MatchFilter = {
  tournamentId: string;
  divisionId: string;
  status: 'all' | 'unplayed' | 'played';
  playerId: string;
};

export function filterMatches(matches: Match[], f: MatchFilter): Match[] {
  return matches
    .filter(m =>
      m.tournament_id === f.tournamentId &&
      (!f.divisionId || m.division_id === f.divisionId) &&
      (f.status === 'all' || (f.status === 'played') === (m.status === 'played')) &&
      (!f.playerId || m.home_player_id === f.playerId || m.away_player_id === f.playerId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
