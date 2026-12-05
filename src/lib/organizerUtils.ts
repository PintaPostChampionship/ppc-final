// Lógica pura del panel de organizadores.
import type { Profile, Division, Registration } from '../types';

export type RegistrationPreview = {
  blocking: number;
  pending: { match_id: string; opponent: string; status: string; date: string | null }[];
};

export function describeAction(
  kind: 'move' | 'remove',
  player: string,
  preview: RegistrationPreview,
): { allowed: boolean; message: string } {
  const verb = kind === 'move' ? 'mover' : 'quitar';
  if (preview.blocking > 0) {
    return {
      allowed: false,
      message: `No se puede ${verb} a ${player}: tiene ${preview.blocking} partido(s) jugados, en vivo o de llaves. Usa "Retirar".`,
    };
  }
  if (preview.pending.length === 0) {
    return { allowed: true, message: `Se va a ${verb} a ${player}. No tiene partidos agendados.` };
  }
  const lines = preview.pending.map(m => {
    const date = m.date ? ` (${m.date.slice(0, 10).split('-').reverse().join('/')})` : '';
    return `• vs ${m.opponent}${date}`;
  });
  return {
    allowed: true,
    message: `Se va a ${verb} a ${player} y se borrarán ${preview.pending.length} partido(s) sin jugar:\n${lines.join('\n')}`,
  };
}

const normalize = (s?: string | null) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function searchPlayers(profiles: Profile[], query: string): Profile[] {
  const q = normalize(query);
  if (!q) return [];
  return profiles
    .filter(p => [p.name, p.nickname, p.email].some(v => normalize(v).includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .slice(0, 20);
}

export function capacityWarning(division: Division, registrations: Registration[]): string | null {
  if (!division.capacity) return null;
  const active = registrations.filter(
    r => r.division_id === division.id && (r.status ?? 'active') === 'active',
  ).length;
  return active >= division.capacity
    ? `${division.name} ya tiene ${active} jugadores activos (cupo ${division.capacity}).`
    : null;
}

/** Cuadro más chico (2 a 32) donde caben `players` jugadores. */
export function bracketSize(players: number): number | null {
  return players < 2 ? null : [2, 4, 8, 16, 32].find(s => s >= players) ?? null;
}

/**
 * Sorteo: devuelve los puestos en orden (1 vs 2, 3 vs 4...), `null` = pase libre.
 * Los pases libres se reparten entre los cruces, nunca dos en el mismo.
 */
export function randomDraw(ids: string[], random: () => number = Math.random): (string | null)[] {
  const size = bracketSize(ids.length);
  if (!size) return [];
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const crosses = size / 2;
  const byes = size - pool.length;
  const byeCrosses = new Set(Array.from({ length: byes }, (_, i) => Math.floor((i * crosses) / byes)));
  return Array.from({ length: crosses }, (_, i) => [
    pool.shift()!,
    byeCrosses.has(i) ? null : pool.shift()!,
  ]).flat();
}

export function validateSlots(slots: (string | null)[], playerIds: string[]): string | null {
  for (let i = 0; i < slots.length; i += 2) {
    if (!slots[i] && !slots[i + 1]) return `El cruce ${i / 2 + 1} está vacío.`;
  }
  const placed = slots.filter(Boolean) as string[];
  if (new Set(placed).size !== placed.length) return 'Hay un jugador repetido.';
  const missing = playerIds.filter(id => !placed.includes(id)).length;
  return missing ? `Falta ubicar ${missing} jugador(es).` : null;
}

/** Misma regla que el control de la base: interruptor, estado y fecha límite (día de Londres). */
export function isRegistrationOpen(
  t: { status: string; registration_open?: boolean; registration_deadline?: string | null },
  now: Date = new Date(),
): boolean {
  if (!t.registration_open || !['active', 'upcoming'].includes(t.status)) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
  return !t.registration_deadline || t.registration_deadline >= today;
}

export const isClosedError = (err: { message?: string } | null | undefined) =>
  !!err?.message?.includes('inscripciones de este torneo estan cerradas');

/** División actual del jugador (como el buscador del navbar): liga activa; si no tiene, calibración. */
export function currentDivisionName(
  profileId: string,
  registrations: Registration[],
  tournaments: { id: string; name: string; status: string; format?: string; sort_order?: number }[],
  divisions: { id: string; name: string }[],
): string {
  const best = registrations
    .filter(r => r.profile_id === profileId && (r.status ?? 'active') === 'active')
    .map(r => ({ r, t: tournaments.find(t => t.id === r.tournament_id) }))
    .filter(x => x.t && x.t.status === 'active' && x.t.format !== 'knockout')
    .sort((a, b) =>
      Number(/^Calibraciones/i.test(a.t!.name)) - Number(/^Calibraciones/i.test(b.t!.name)) ||
      (a.t!.sort_order ?? 99) - (b.t!.sort_order ?? 99))[0];
  return divisions.find(d => d.id === best?.r.division_id)?.name ?? '';
}
