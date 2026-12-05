import { describe, it, expect } from 'vitest';
import { describeLog, filterMatches } from '../lib/historyUtils';

const names = {
  player: (id: string) => ({ p1: 'Ana', p2: 'Bea' }[id] ?? ''),
  tournament: (id: string) => (id === 't' ? 'PPC Edición 6' : ''),
  division: (id: string) => (id === 'd' ? 'Oro' : id === 'e' ? 'Plata' : ''),
};
const row = (action: string, before: unknown, after: unknown) => ({ action, before, after });

describe('describeLog', () => {
  it('dice qué pasó, a quién y dónde', () => {
    const r = describeLog(row('add_registration', null, { profile_id: 'p1', tournament_id: 't', division_id: 'd' }), names);
    expect(r.title).toBe('Inscribió a un jugador');
    expect(r.detail).toBe('Ana · PPC Edición 6 · Oro');
  });
  it('muestra el cambio de división', () => {
    const base = { profile_id: 'p1', tournament_id: 't' };
    const r = describeLog(row('move_registration', { ...base, division_id: 'd' }, { ...base, division_id: 'e' }), names);
    expect(r.detail).toContain('Oro → Plata');
  });
  it('tolera listas, nombres propios y acciones desconocidas', () => {
    expect(describeLog(row('delete_bracket', [{ tournament_id: 't', division_id: 'd' }], null), names).detail).toBe('PPC Edición 6 · Oro');
    expect(describeLog(row('save_tournament', null, { id: 't', name: 'Copa X' }), names).detail).toBe('Copa X');
    expect(describeLog(row('otra', null, null), names)).toEqual({ title: 'otra', detail: '' });
  });
});

describe('filterMatches', () => {
  const m = (id: string, status: string, date: string, home = 'p1', away = 'p2', division_id = 'd') =>
    ({ id, status, date, home_player_id: home, away_player_id: away, tournament_id: 't', division_id }) as any;
  const all = [m('1', 'played', '2026-01-01'), m('2', 'scheduled', '2026-03-01'), m('3', 'pending', '2026-02-01', 'p3', 'p4', 'e')];
  const base = { tournamentId: 't', divisionId: '', status: 'all' as const, playerId: '' };

  it('filtra por estado, división y jugador; lo más reciente primero', () => {
    expect(filterMatches(all, base).map(x => x.id)).toEqual(['2', '3', '1']);
    expect(filterMatches(all, { ...base, status: 'unplayed' }).map(x => x.id)).toEqual(['2', '3']);
    expect(filterMatches(all, { ...base, status: 'played' }).map(x => x.id)).toEqual(['1']);
    expect(filterMatches(all, { ...base, divisionId: 'e' }).map(x => x.id)).toEqual(['3']);
    expect(filterMatches(all, { ...base, playerId: 'p2' }).map(x => x.id)).toEqual(['2', '1']);
  });
});
