import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { uiName } from '../../lib/displayUtils';
import { PlayerPicker } from './PlayerPicker';
import type { Profile } from '../../types';

/** Lista de organizadores. Solo la ven y la editan los admin. */
export function OrganizersSection({ profiles }: { profiles: Profile[] }) {
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('organizers').select('profile_id');
    if (err) { setError(err.message); return; }
    setError('');
    setIds((data ?? []).map(r => r.profile_id as string));
  }, []);

  useEffect(() => { load(); }, [load]);

  const change = async (fn: 'org_add_organizer' | 'org_remove_organizer', player: Profile) => {
    const question = fn === 'org_add_organizer'
      ? `¿Dar acceso de organizador a ${uiName(player.name)}?`
      : `¿Quitar el acceso de organizador a ${uiName(player.name)}?`;
    if (!window.confirm(question)) return;
    setBusy(true);
    const { error: err } = await supabase.rpc(fn, { p_profile_id: player.id });
    if (err) alert(`No se pudo guardar: ${err.message}`);
    await load();
    setBusy(false);
  };

  const admins = profiles.filter(p => p.role === 'admin');
  const organizers = profiles.filter(p => ids.includes(p.id) && p.role !== 'admin');

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-rose-700">No se pudo cargar la lista: {error}</p>}

      <div className="bg-white rounded-xl p-4 border border-gray-200">
        <h3 className="text-sm font-bold text-gray-700 mb-2">Organizadores</h3>
        <ul className="space-y-1">
          {admins.map(p => (
            <li key={p.id} className="flex justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">
              {uiName(p.name)}<span className="text-xs text-gray-500">Admin (automático)</span>
            </li>
          ))}
          {organizers.map(p => (
            <li key={p.id} className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">
              {uiName(p.name)}
              <button
                disabled={busy}
                onClick={() => change('org_remove_organizer', p)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-700 hover:text-white disabled:opacity-50"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
        <h3 className="text-sm font-bold text-gray-700">Agregar organizador</h3>
        <PlayerPicker
          profiles={profiles.filter(p => p.role !== 'admin' && !ids.includes(p.id))}
          onPick={p => change('org_add_organizer', p)}
          disabled={busy}
        />
      </div>
    </div>
  );
}
