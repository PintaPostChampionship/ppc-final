import { describe, it, expect } from 'vitest';
import { describeAction, searchPlayers, capacityWarning, bracketSize, randomDraw, validateSlots } from '../lib/organizerUtils';
import type { Profile, Division, Registration } from '../types';

const profile = (id: string, name: string, extra: Partial<Profile> = {}): Profile =>
  ({ id, name, role: 'player', created_at: '', ...extra });
const reg = (id: string, division_id: string, status: 'active' | 'retired'): Registration =>
  ({ id, tournament_id: 't', division_id, profile_id: id, created_at: '', status });

describe('describeAction', () => {
  it('bloquea si hay partidos jugados y sugiere retirar', () => {
    const r = describeAction('move', 'Ana', { blocking: 1, pending: [] });
    expect(r.allowed).toBe(false);
    expect(r.message).toContain('Retirar');
  });

  it('nombra los rivales de los partidos que se borrarán', () => {
    const r = describeAction('remove', 'Ana', {
      blocking: 0,
      pending: [
        { match_id: '1', opponent: 'Bea', status: 'scheduled', date: '2026-12-10T10:00:00Z' },
        { match_id: '2', opponent: 'Carla', status: 'pending', date: null },
      ],
    });
    expect(r.allowed).toBe(true);
    expect(r.message).toContain('Bea');
    expect(r.message).toContain('Carla');
    expect(r.message).toContain('2');
  });
});

describe('searchPlayers', () => {
  const list = [profile('1', 'José Pérez'), profile('2', 'Ana', { nickname: 'Pepa' }), profile('3', 'Luis', { email: 'lucho@x.com' })];

  it('ignora tildes y busca en nombre, apodo y email', () => {
    expect(searchPlayers(list, 'jose').map(p => p.id)).toEqual(['1']);
    expect(searchPlayers(list, 'pepa').map(p => p.id)).toEqual(['2']);
    expect(searchPlayers(list, 'lucho').map(p => p.id)).toEqual(['3']);
  });

  it('sin texto no devuelve nada y limita a 20', () => {
    expect(searchPlayers(list, '  ')).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => profile(String(i), `Jugador ${i}`));
    expect(searchPlayers(many, 'jugador')).toHaveLength(20);
  });
});

describe('capacityWarning', () => {
  const division = { id: 'd', tournament_id: 't', name: 'Oro', capacity: 2 } as Division;

  it('avisa cuando los activos llenan la división', () => {
    expect(capacityWarning(division, [reg('a', 'd', 'active'), reg('b', 'd', 'active'), reg('c', 'd', 'retired')])).toContain('2');
  });

  it('no cuenta retirados ni avisa sin cupo definido', () => {
    expect(capacityWarning(division, [reg('a', 'd', 'active'), reg('b', 'd', 'retired')])).toBeNull();
    expect(capacityWarning({ ...division, capacity: undefined }, [reg('a', 'd', 'active')])).toBeNull();
  });
});

describe('llaves', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

  it('usa el cuadro más chico donde caben todos (máximo 32)', () => {
    expect([2, 3, 4, 5, 9, 32].map(bracketSize)).toEqual([2, 4, 4, 8, 16, 32]);
    expect(bracketSize(1)).toBeNull();
    expect(bracketSize(33)).toBeNull();
  });

  it('el sorteo ubica a todos sin cruces vacíos y reparte los pases libres', () => {
    for (let n = 2; n <= 32; n++) {
      const slots = randomDraw(ids(n));
      expect(slots).toHaveLength(bracketSize(n)!);
      expect(validateSlots(slots, ids(n))).toBeNull();
    }
    const five = randomDraw(ids(5)); // 3 pases libres repartidos en ambos lados
    expect(five.slice(0, 4)).toContain(null);
    expect(five.slice(4)).toContain(null);
  });

  it('rechaza cruces vacíos, repetidos y jugadores sin ubicar', () => {
    expect(validateSlots(['p0', 'p1', null, null], ids(2))).toContain('vacío');
    expect(validateSlots(['p0', 'p0', 'p1', null], ids(2))).toContain('repetido');
    expect(validateSlots(['p0', 'p1', 'p2', null], ids(4))).toContain('Falta');
  });
});
