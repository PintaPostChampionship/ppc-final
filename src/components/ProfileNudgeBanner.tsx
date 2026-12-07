import { useState } from 'react';
import type { PlayerCard } from '../types';
import { profileNudge } from '../lib/profileCompletion';

const storageKey = (userId: string) => `ppc_profile_nudge_dismissed_${userId}`;

function readDismissed(userId: string): number | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Aviso del Inicio para que el jugador complete o actualice su ficha. */
export function ProfileNudgeBanner({ userId, card, onGo }: {
  userId: string;
  card: Partial<PlayerCard> | null;
  onGo: () => void;
}) {
  const [dismissedAt, setDismissedAt] = useState<number | null>(() => readDismissed(userId));
  const nudge = profileNudge(card, dismissedAt, Date.now());
  if (!nudge) return null;

  const dismiss = () => {
    const now = Date.now();
    try { localStorage.setItem(storageKey(userId), String(now)); } catch { /* sin almacenamiento: solo se oculta ahora */ }
    setDismissedAt(now);
  };

  const title =
    nudge.kind === 'create' ? 'Crea tu ficha de jugador'
    : nudge.kind === 'complete' ? 'Recuerda completar tu perfil'
    : 'Recuerda actualizar tu perfil';

  const text =
    nudge.kind === 'create'
      ? 'Así el resto de la liga te conoce: nacionalidad, mano dominante, raqueta y más.'
      : nudge.kind === 'complete'
        ? `Tu ficha está al ${nudge.percent}%. Falta: ${nudge.missing.slice(0, 3).join(', ')}${nudge.missing.length > 3 ? ` y ${nudge.missing.length - 3} más` : ''}.`
        : 'Tu ficha está completa. Si algo cambió (raqueta, objetivo, peso), actualízala.';

  const cta = nudge.kind === 'create' ? 'Crear ficha' : nudge.kind === 'complete' ? 'Completar' : 'Actualizar';

  return (
    <div className="relative z-10 mb-2 max-w-md mx-auto text-left sm:-mt-24">
      <div className="bg-white/90 backdrop-blur rounded-xl shadow-md p-3" role="region" aria-label="Aviso de perfil">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800 leading-tight">{title}</p>
            <p className="text-xs text-gray-600 mt-0.5">{text}</p>
          </div>
          <button type="button" onClick={dismiss} className="p-1 text-gray-400 hover:text-gray-600 shrink-0" aria-label="Cerrar aviso">
            ✕
          </button>
        </div>
        {nudge.kind !== 'create' && (
          <div className="mt-2 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={nudge.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Ficha completada">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${nudge.percent}%` }} />
          </div>
        )}
        <div className="mt-2 flex justify-center">
          <button
            type="button"
            onClick={onGo}
            className="px-4 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 transition"
          >
            {cta}
          </button>
        </div>
      </div>
    </div>
  );
}
