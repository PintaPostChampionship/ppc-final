import { describe, it, expect } from 'vitest';
import { currentDivisionName } from '../lib/organizerUtils';

const tournaments = [
  { id: 'old', name: 'PPC Edición 5', status: 'finished', format: 'league' },
  { id: 'now', name: 'PPC Edición 6', status: 'active', format: 'league' },
  { id: 'cup', name: 'Forest Cup', status: 'active', format: 'knockout' },
  { id: 'cal', name: 'Calibraciones 7ma Temporada', status: 'active', format: 'league' },
] as any[];
const divisions = [
  { id: 'd5', name: 'Plata' }, { id: 'd6', name: 'Oro' },
  { id: 'dc', name: 'Forest Cup' }, { id: 'dk', name: 'Calibración Hombres' },
] as any[];
const reg = (tournament_id: string, division_id: string, status = 'active') =>
  ({ profile_id: 'p', tournament_id, division_id, status }) as any;
const name = (regs: any[]) => currentDivisionName('p', regs, tournaments, divisions);

describe('currentDivisionName', () => {
  it('muestra la división de la liga activa, no la copa ni ediciones pasadas', () => {
    expect(name([reg('old', 'd5'), reg('cup', 'dc'), reg('cal', 'dk'), reg('now', 'd6')])).toBe('Oro');
  });
  it('usa calibración si no tiene liga', () => {
    expect(name([reg('cal', 'dk'), reg('old', 'd5')])).toBe('Calibración Hombres');
  });
  it('vacío si no juega ahora o está retirado', () => {
    expect(name([reg('old', 'd5'), reg('now', 'd6', 'retired')])).toBe('');
  });
});
