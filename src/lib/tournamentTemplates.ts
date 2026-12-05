// Plantillas para crear torneos desde el panel.
import { compareDivisions } from './displayUtils';
import type { Tournament, Division } from '../types';

export type TemplateKind = 'men' | 'women' | 'knockout' | 'calibration';

export type DivisionDraft = {
  name: string;
  color: string;
  capacity: number;
  direct_promotion_slots: number;
  promotion_playoff_slots: number;
  relegation_playoff_slots: number;
  direct_relegation_slots: number;
};

export const emptyDivision = (name = '', capacity = 12): DivisionDraft => ({
  name,
  color: '#059669',
  capacity,
  direct_promotion_slots: 0,
  promotion_playoff_slots: 0,
  relegation_playoff_slots: 0,
  direct_relegation_slots: 0,
});

const fromDivision = (d: Division): DivisionDraft => ({
  name: d.name,
  color: d.color || '#059669',
  capacity: d.capacity || 12,
  direct_promotion_slots: d.direct_promotion_slots ?? 0,
  promotion_playoff_slots: d.promotion_playoff_slots ?? 0,
  relegation_playoff_slots: d.relegation_playoff_slots ?? 0,
  direct_relegation_slots: d.direct_relegation_slots ?? 0,
});

const ordinal = (n: number) =>
  `${n}${['', 'ra', 'da', 'ra', 'ta', 'ta', 'ta', 'ma', 'va', 'na', 'ma'][n] ?? 'ma'}`;

/** Última edición según el número del nombre. */
function latest(tournaments: Tournament[], pattern: RegExp) {
  return tournaments
    .map(t => ({ t, n: Number(t.name.match(pattern)?.[1]) }))
    .filter(x => x.n)
    .sort((a, b) => b.n - a.n)[0];
}

export function tournamentTemplate(kind: TemplateKind, tournaments: Tournament[], divisions: Division[]) {
  if (kind === 'knockout') {
    return { name: '', season: '', format: 'knockout' as const, sortOrder: 50, divisions: [emptyDivision('', 16)] };
  }
  const pattern = {
    men: /^PPC Edición (\d+)/i,
    women: /^WPPC Edición (\d+)/i,
    calibration: /^Calibraciones (\d+)/i,
  }[kind];
  const last = latest(tournaments, pattern);
  const next = (last?.n ?? 0) + 1;
  const previous = divisions.filter(d => d.tournament_id === last?.t.id).sort(compareDivisions).map(fromDivision);

  if (kind === 'calibration') {
    return {
      name: `Calibraciones ${ordinal(next)} Temporada`,
      season: '',
      format: 'league' as const,
      sortOrder: last?.t.sort_order ?? 999,
      divisions: ['Hombres', 'Mujeres'].map(g => ({
        ...(previous.find(d => d.name.includes(g)) ?? emptyDivision('', 16)),
        name: `Calibración ${g}`,
      })),
    };
  }
  const prefix = kind === 'men' ? 'PPC' : 'WPPC';
  return {
    name: `${prefix} Edición ${next}`,
    season: `${prefix} ${next}`,
    format: 'league' as const,
    sortOrder: last?.t.sort_order ?? (kind === 'men' ? 1 : 2),
    divisions: previous.length ? previous : [emptyDivision('Oro')],
  };
}

export function validateDivisions(divisions: DivisionDraft[]): string | null {
  if (divisions.length === 0) return 'Debe haber al menos una división.';
  const names = divisions.map(d => d.name.trim().toLowerCase());
  if (names.some(n => !n)) return 'Hay una división sin nombre.';
  if (new Set(names).size !== names.length) return 'Hay nombres de división repetidos.';
  if (divisions.some(d => !d.capacity || d.capacity < 1)) return 'Cada división necesita un cupo.';
  return null;
}
