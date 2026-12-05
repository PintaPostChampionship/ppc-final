import { describe, it, expect } from 'vitest';
import { tournamentTemplate, validateDivisions } from '../lib/tournamentTemplates';
import type { Tournament, Division } from '../types';

const t = (id: string, name: string, sort_order = 1) =>
  ({ id, name, season: '', start_date: '2026-01-01', end_date: '', status: 'finished', sort_order }) as Tournament;
const d = (tournament_id: string, name: string, capacity: number) =>
  ({ id: tournament_id + name, tournament_id, name, capacity, color: '#111111', direct_promotion_slots: 2 }) as Division;

const tournaments = [t('a', 'PPC Edición 5'), t('b', 'PPC Edición 6'), t('w', 'WPPC Edición 3', 2),
  t('c', 'Calibraciones 7ma Temporada', 999), t('k', 'PPC Cup 2026')];
const divisions = [d('a', 'Oro', 5), d('b', 'Plata', 12), d('b', 'Oro', 11), d('w', 'Oro', 8),
  d('c', 'Calibración Mujeres', 15), d('c', 'Calibración Hombres', 20)];

describe('tournamentTemplate', () => {
  it('hombres: siguiente edición con las divisiones de la última, en orden', () => {
    const r = tournamentTemplate('men', tournaments, divisions);
    expect(r.name).toBe('PPC Edición 7');
    expect(r.season).toBe('PPC 7');
    expect(r.divisions.map(x => [x.name, x.capacity])).toEqual([['Oro', 11], ['Plata', 12]]);
    expect(r.divisions[0].direct_promotion_slots).toBe(2);
  });

  it('mujeres no se mezcla con hombres', () => {
    const r = tournamentTemplate('women', tournaments, divisions);
    expect(r.name).toBe('WPPC Edición 4');
    expect(r.divisions.map(x => x.name)).toEqual(['Oro']);
  });

  it('calibraciones: Hombres y Mujeres con los cupos anteriores', () => {
    const r = tournamentTemplate('calibration', tournaments, divisions);
    expect(r.name).toBe('Calibraciones 8va Temporada');
    expect(r.divisions.map(x => [x.name, x.capacity])).toEqual([['Calibración Hombres', 20], ['Calibración Mujeres', 15]]);
  });

  it('knockout: nombre libre y una división de 16', () => {
    const r = tournamentTemplate('knockout', tournaments, divisions);
    expect(r.format).toBe('knockout');
    expect(r.name).toBe('');
    expect(r.divisions).toHaveLength(1);
    expect(r.divisions[0].capacity).toBe(16);
  });
});

describe('validateDivisions', () => {
  const ok = tournamentTemplate('men', tournaments, divisions).divisions;
  it('exige al menos una, con nombre único y cupo', () => {
    expect(validateDivisions(ok)).toBeNull();
    expect(validateDivisions([])).toContain('al menos');
    expect(validateDivisions([ok[0], { ...ok[0], name: ' oro ' }])).toContain('repetid');
    expect(validateDivisions([{ ...ok[0], name: ' ' }])).toContain('nombre');
    expect(validateDivisions([{ ...ok[0], capacity: 0 }])).toContain('cupo');
  });
});
