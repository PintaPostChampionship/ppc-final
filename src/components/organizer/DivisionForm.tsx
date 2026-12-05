import React, { useState } from 'react';
import { PlayerPicker, fieldClass } from './PlayerPicker';
import { uiName } from '../../lib/displayUtils';
import type { Division, Profile } from '../../types';

const SLOTS = [
  ['direct_promotion_slots', 'Ascienden directo'],
  ['promotion_playoff_slots', 'Playoff de ascenso'],
  ['relegation_playoff_slots', 'Playoff de descenso'],
  ['direct_relegation_slots', 'Descienden directo'],
] as const;

/** Crear (sin `division`) o editar una división. `onSave` devuelve true si se guardó. */
export function DivisionForm({
  tournamentId,
  division,
  profiles,
  busy,
  onSave,
  onDelete,
}: {
  tournamentId: string;
  division?: Division;
  profiles: Profile[];
  busy: boolean;
  onSave: (args: Record<string, unknown>) => Promise<boolean>;
  onDelete?: () => void;
}) {
  const blank = {
    name: division?.name ?? '',
    color: division?.color || '#059669',
    capacity: String(division?.capacity ?? 12),
    direct_promotion_slots: String(division?.direct_promotion_slots ?? 0),
    promotion_playoff_slots: String(division?.promotion_playoff_slots ?? 0),
    relegation_playoff_slots: String(division?.relegation_playoff_slots ?? 0),
    direct_relegation_slots: String(division?.direct_relegation_slots ?? 0),
    captain: division?.captain_profile_id ?? '',
  };
  const [form, setForm] = useState(blank);
  const set = (key: keyof typeof blank, value: string) => setForm(f => ({ ...f, [key]: value }));
  const captain = profiles.find(p => p.id === form.captain);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await onSave({
      p_id: division?.id ?? null,
      p_tournament_id: tournamentId,
      p_name: form.name,
      p_color: form.color,
      p_capacity: Number(form.capacity) || null,
      p_direct_promotion: Number(form.direct_promotion_slots),
      p_promotion_playoff: Number(form.promotion_playoff_slots),
      p_relegation_playoff: Number(form.relegation_playoff_slots),
      p_direct_relegation: Number(form.direct_relegation_slots),
      p_captain: form.captain || null,
    });
    if (saved && !division) setForm(blank);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-[1fr_auto_6rem] gap-2">
        <label className="text-xs text-gray-500">
          Nombre
          <input required value={form.name} onChange={e => set('name', e.target.value)} className={fieldClass} />
        </label>
        <label className="text-xs text-gray-500">
          Color
          <input type="color" value={form.color} onChange={e => set('color', e.target.value)}
            className="block h-[38px] w-12 rounded-lg border border-gray-300" />
        </label>
        <label className="text-xs text-gray-500">
          Cupos
          <input type="number" min={1} value={form.capacity} onChange={e => set('capacity', e.target.value)} className={fieldClass} />
        </label>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {SLOTS.map(([key, label]) => (
          <label key={key} className="text-xs text-gray-500">
            {label}
            <input type="number" min={0} value={form[key]} onChange={e => set(key, e.target.value)} className={fieldClass} />
          </label>
        ))}
      </div>
      <div className="text-xs text-gray-500">
        Capitán
        <div className="flex items-center gap-2 py-1 text-sm text-gray-800">
          {form.captain ? uiName(captain?.name) || '—' : 'Sin asignar'}
          {form.captain && (
            <button type="button" onClick={() => set('captain', '')} className="text-xs text-rose-700 underline">Quitar</button>
          )}
        </div>
        <PlayerPicker profiles={profiles} onPick={p => set('captain', p.id)}
          placeholder={form.captain ? 'Cambiar capitán: busca por nombre...' : 'Buscar capitán por nombre...'} />
        {form.captain !== blank.captain && (
          <p className="mt-1 text-amber-700">Falta tocar "{division ? 'Guardar' : 'Agregar'} división".</p>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
          {division ? 'Guardar división' : 'Agregar división'}
        </button>
        {onDelete && (
          <button type="button" disabled={busy} onClick={onDelete}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-700 hover:text-white disabled:opacity-50">
            Borrar
          </button>
        )}
      </div>
    </form>
  );
}
