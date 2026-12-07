import { describe, it, expect } from 'vitest';
import { profileCompletion, profileNudge, PROFILE_FIELD_COUNT } from '../lib/profileCompletion';

const FULL = {
  profile_id: 'p1',
  nickname: 'Rafa',
  birth_date: '1990-05-01',
  weight_kg: 75,
  height_cm: 180,
  nationality: 'Chile',
  birth_place: 'Santiago',
  dominant_hand: 'right',
  backhand_style: 'one_handed',
  ppc_objective: 'Pasarlo bien',
  favourite_shot: 'Derecha',
  favourite_surface: 'Arcilla',
  favourite_player: 'Nadal',
  racket_brand: 'Babolat',
  racket_model: 'Pure Drive',
  tennis_start_year: 2010,
};

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 7);

describe('profileCompletion', () => {
  it('sin ficha: 0 de 15 y falta todo', () => {
    const r = profileCompletion(null);
    expect(PROFILE_FIELD_COUNT).toBe(15);
    expect(r).toMatchObject({ filled: 0, total: 15, percent: 0 });
    expect(r.missing).toHaveLength(15);
  });

  it('ficha completa: 100% y nada falta', () => {
    expect(profileCompletion(FULL)).toMatchObject({ filled: 15, percent: 100, missing: [] });
  });

  it('texto vacío o solo espacios no cuenta', () => {
    const r = profileCompletion({ ...FULL, nationality: '   ', nickname: '' });
    expect(r.filled).toBe(13);
    expect(r.missing).toContain('Nacionalidad');
    expect(r.missing).toContain('Apodo');
  });

  it('la fecha de nacimiento cuenta; la edad suelta no', () => {
    const sinFecha = profileCompletion({ ...FULL, birth_date: null, age: 34 });
    expect(sinFecha.filled).toBe(14);
    expect(sinFecha.missing).toEqual(['Fecha de nacimiento']);
  });

  it('el porcentaje se redondea a entero', () => {
    const r = profileCompletion({ profile_id: 'p', nickname: 'a', nationality: 'Chile' });
    expect(r.filled).toBe(2);
    expect(r.percent).toBe(13);
  });

  it('números en cero no cuentan', () => {
    expect(profileCompletion({ ...FULL, weight_kg: 0 }).filled).toBe(14);
  });
});

describe('profileNudge', () => {
  it('sin ficha: invita a crearla', () => {
    expect(profileNudge(null, null, NOW)).toMatchObject({ kind: 'create', percent: 0 });
  });

  it('ficha incompleta: pide completar e informa el porcentaje', () => {
    const n = profileNudge({ ...FULL, nationality: '' }, null, NOW);
    expect(n).toMatchObject({ kind: 'complete', percent: 93, missing: ['Nacionalidad'] });
  });

  it('ficha al 100%: recuerda actualizar', () => {
    expect(profileNudge(FULL, null, NOW)).toMatchObject({ kind: 'update', percent: 100 });
  });

  it('descartado hace 2 días: no se muestra si falta completar', () => {
    expect(profileNudge(null, NOW - 2 * DAY, NOW)).toBeNull();
  });

  it('descartado hace 4 días: vuelve a mostrarse si falta completar', () => {
    expect(profileNudge(null, NOW - 4 * DAY, NOW)).not.toBeNull();
  });

  it('al 100% descartado hace 20 días sigue oculto; a los 31 vuelve', () => {
    expect(profileNudge(FULL, NOW - 20 * DAY, NOW)).toBeNull();
    expect(profileNudge(FULL, NOW - 31 * DAY, NOW)).not.toBeNull();
  });
});
