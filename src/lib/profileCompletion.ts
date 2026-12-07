import type { PlayerCard } from '../types';

/** Campos de la ficha que cuentan para el porcentaje (la fecha de nacimiento reemplaza a la edad). */
export const PROFILE_FIELDS: { key: keyof PlayerCard; label: string; kind: 'text' | 'number' }[] = [
  { key: 'nickname', label: 'Apodo', kind: 'text' },
  { key: 'birth_date', label: 'Fecha de nacimiento', kind: 'text' },
  { key: 'weight_kg', label: 'Peso', kind: 'number' },
  { key: 'height_cm', label: 'Altura', kind: 'number' },
  { key: 'nationality', label: 'Nacionalidad', kind: 'text' },
  { key: 'birth_place', label: 'Lugar de nacimiento', kind: 'text' },
  { key: 'dominant_hand', label: 'Mano dominante', kind: 'text' },
  { key: 'backhand_style', label: 'Revés', kind: 'text' },
  { key: 'ppc_objective', label: 'Objetivo en la PPC', kind: 'text' },
  { key: 'favourite_shot', label: 'Golpe favorito', kind: 'text' },
  { key: 'favourite_surface', label: 'Superficie favorita', kind: 'text' },
  { key: 'favourite_player', label: 'Jugador favorito', kind: 'text' },
  { key: 'racket_brand', label: 'Marca de raqueta', kind: 'text' },
  { key: 'racket_model', label: 'Modelo de raqueta', kind: 'text' },
  { key: 'tennis_start_year', label: 'Año en que empezó a jugar', kind: 'number' },
];

export const PROFILE_FIELD_COUNT = PROFILE_FIELDS.length;

export type ProfileCompletion = { filled: number; total: number; percent: number; missing: string[] };

const isFilled = (value: unknown, kind: 'text' | 'number') =>
  kind === 'number'
    ? typeof value === 'number' && value > 0
    : typeof value === 'string' && value.trim() !== '';

export function profileCompletion(card: Partial<PlayerCard> | null | undefined): ProfileCompletion {
  const missing: string[] = [];
  for (const f of PROFILE_FIELDS) {
    if (!isFilled(card?.[f.key], f.kind)) missing.push(f.label);
  }
  const filled = PROFILE_FIELD_COUNT - missing.length;
  return { filled, total: PROFILE_FIELD_COUNT, percent: Math.round((filled / PROFILE_FIELD_COUNT) * 100), missing };
}

/** Porcentaje mínimo para dar la ficha por completa en los avances de división y torneo. */
export const PROFILE_OK_PERCENT = 50;

export type PlayerProfileStatus = { hasCard: boolean; percent: number; missing: string[]; ok: boolean };

/** Estado de las fichas de un grupo de jugadores (por ejemplo, una división). */
export function divisionProfileSummary(playerIds: string[], cards: Partial<PlayerCard>[]) {
  const cardById = new Map(cards.map(c => [c.profile_id, c]));
  const byId: Record<string, PlayerProfileStatus> = {};
  let complete = 0;
  let incomplete = 0;
  let withoutCard = 0;
  for (const id of playerIds) {
    const card = cardById.get(id);
    const c = profileCompletion(card);
    const ok = !!card && c.percent >= PROFILE_OK_PERCENT;
    byId[id] = { hasCard: !!card, percent: c.percent, missing: c.missing, ok };
    if (!card) withoutCard++;
    else if (ok) complete++;
    else incomplete++;
  }
  const total = playerIds.length;
  return { total, complete, incomplete, withoutCard, percent: total ? Math.round((complete / total) * 100) : 0, byId };
}

export type ProfileNudgeKind ='create' | 'complete' | 'update';
export type ProfileNudge = { kind: ProfileNudgeKind; percent: number; missing: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Cuánto tiempo queda oculto el aviso después de cerrarlo. */
const HIDE_DAYS: Record<ProfileNudgeKind, number> = { create: 3, complete: 3, update: 30 };

/** Qué aviso mostrar en el Inicio (o null si no corresponde). */
export function profileNudge(
  card: Partial<PlayerCard> | null | undefined,
  dismissedAtMs: number | null,
  nowMs: number,
): ProfileNudge | null {
  const c = profileCompletion(card);
  const kind: ProfileNudgeKind = !card ? 'create' : c.percent < 100 ? 'complete' : 'update';
  if (dismissedAtMs != null && nowMs - dismissedAtMs < HIDE_DAYS[kind] * DAY_MS) return null;
  return { kind, percent: c.percent, missing: c.missing };
}
