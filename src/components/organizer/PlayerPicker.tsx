import React, { createContext, useContext, useState } from 'react';
import { searchPlayers } from '../../lib/organizerUtils';
import { uiName } from '../../lib/displayUtils';
import type { Profile } from '../../types';

export const fieldClass =
  'w-full bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 placeholder-gray-400';

/** División actual de cada jugador, para mostrarla en los resultados. */
export const PlayerDivision = createContext<(id: string) => string>(() => '');

/** Buscador de jugadores con cuenta, igual al del navbar (foto, nombre y división). */
export function PlayerPicker({
  profiles,
  onPick,
  disabled,
  placeholder = 'Buscar jugador por nombre...',
  tag,
}: {
  profiles: Profile[];
  onPick: (player: Profile) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Texto extra junto a cada resultado. */
  tag?: (id: string) => string;
}) {
  const subtitle = useContext(PlayerDivision);
  const [query, setQuery] = useState('');
  const results = searchPlayers(profiles, query);

  return (
    <div>
      <input
        type="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} // no enviar el formulario que lo contiene
        placeholder={placeholder}
        aria-label={placeholder}
        className={fieldClass}
      />
      {query.trim() && (
        <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white">
          {results.length === 0 && <p className="px-3 py-2 text-sm text-gray-500">Sin resultados.</p>}
          {results.map(p => (
            <button
              key={p.id}
              type="button"
              disabled={disabled}
              onClick={() => { onPick(p); setQuery(''); }}
              className="flex w-full items-center gap-2.5 text-left px-3 py-2 text-sm text-gray-800 hover:bg-gray-100 disabled:opacity-50"
            >
              <img
                src={p.avatar_url || '/default-avatar.png'}
                onError={e => { e.currentTarget.src = '/default-avatar.png'; }}
                alt=""
                className="w-7 h-7 shrink-0 rounded-full object-cover ring-1 ring-gray-200"
              />
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {uiName(p.name)}
                  {tag && <span className="ml-2 text-xs font-semibold text-emerald-700">{tag(p.id)}</span>}
                </span>
                <span className="block truncate text-[11px] text-gray-500">{subtitle(p.id)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Campo de jugador: muestra el elegido o el buscador. */
export function PlayerField({ profiles, value, onChange, placeholder, tag }: {
  profiles: Profile[];
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  tag?: (id: string) => string;
}) {
  if (!value) {
    return <PlayerPicker profiles={profiles} onPick={p => onChange(p.id)} placeholder={placeholder} tag={tag} />;
  }
  return (
    <div className={`${fieldClass} flex items-center gap-2`}>
      <span className="flex-1 truncate">{uiName(profiles.find(p => p.id === value)?.name) || '—'}</span>
      <button type="button" onClick={() => onChange(null)} className="text-xs text-rose-700 underline">Quitar</button>
    </div>
  );
}
