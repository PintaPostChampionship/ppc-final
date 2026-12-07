import { describe, it, expect } from 'vitest';
import { matchProgress, matchesPerOpponent } from '../lib/divisionProgress';
import { divisionProfileSummary } from '../lib/profileCompletion';

describe('matchProgress', () => {
  it('11 jugadores, una vez cada uno: 55 partidos y 12 jugados = 22%', () => {
    expect(matchProgress(11, 12, 1)).toEqual({ expected: 55, played: 12, percent: 22 });
  });

  it('ida y vuelta duplica los partidos esperados', () => {
    expect(matchProgress(8, 28, 2)).toEqual({ expected: 56, played: 28, percent: 50 });
  });

  it('sin jugadores o con uno solo no hay partidos esperados y el avance es 0', () => {
    expect(matchProgress(0, 0)).toEqual({ expected: 0, played: 0, percent: 0 });
    expect(matchProgress(1, 0)).toEqual({ expected: 0, played: 0, percent: 0 });
  });

  it('nunca pasa de 100%', () => {
    expect(matchProgress(3, 9, 1).percent).toBe(100);
  });
});

describe('matchesPerOpponent', () => {
  it('Diamante de Edición 3 se juega ida y vuelta; el resto una vez', () => {
    expect(matchesPerOpponent('3c57c9af-57b8-476c-9923-54d36d4f7b8a', 'Diamante')).toBe(2);
    expect(matchesPerOpponent('3c57c9af-57b8-476c-9923-54d36d4f7b8a', 'Oro')).toBe(1);
    expect(matchesPerOpponent('otro', 'Diamante')).toBe(1);
  });
});

const FULL = {
  nickname: 'a', birth_date: '1990-01-01', weight_kg: 70, height_cm: 170, nationality: 'Chile', birth_place: 'x',
  dominant_hand: 'right', backhand_style: 'one', ppc_objective: 'x', favourite_shot: 'x', favourite_surface: 'x',
  favourite_player: 'x', racket_brand: 'x', racket_model: 'x', tennis_start_year: 2000,
};

describe('divisionProfileSummary', () => {
  const HALF = { nickname: 'a', birth_date: '1990-01-01', weight_kg: 70, height_cm: 170, nationality: 'Chile', birth_place: 'x', dominant_hand: 'right', backhand_style: 'one' };
  const cards = [
    { profile_id: 'a', ...FULL },
    { profile_id: 'b', ...FULL, nationality: '' },
    { profile_id: 'm', ...HALF },
    { profile_id: 'l', nickname: 'Solo apodo' },
    { profile_id: 'zz', ...FULL },
  ];

  it('desde el 50% la ficha cuenta como completa para el avance', () => {
    const s = divisionProfileSummary(['a', 'b', 'm', 'l', 'c'], cards);
    expect(s).toMatchObject({ total: 5, complete: 3, incomplete: 1, withoutCard: 1, percent: 60 });
  });

  it('justo 8 de 15 campos (53%) cuenta; 7 de 15 (47%) no', () => {
    const siete = { profile_id: 's', ...HALF, dominant_hand: '' };
    expect(divisionProfileSummary(['m'], [{ profile_id: 'm', ...HALF }]).complete).toBe(1);
    expect(divisionProfileSummary(['s'], [siete]).incomplete).toBe(1);
  });

  it('entrega el estado de cada jugador', () => {
    const s = divisionProfileSummary(['a', 'l', 'c'], cards);
    expect(s.byId.a).toMatchObject({ hasCard: true, percent: 100, ok: true });
    expect(s.byId.l).toMatchObject({ hasCard: true, percent: 7, ok: false });
    expect(s.byId.c).toMatchObject({ hasCard: false, percent: 0, ok: false });
  });

  it('sin jugadores: todo en cero', () => {
    expect(divisionProfileSummary([], cards)).toMatchObject({ total: 0, complete: 0, percent: 0 });
  });
});
