import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { describeLog } from '../../lib/historyUtils';
import { uiName } from '../../lib/displayUtils';
import type { Tournament, Division, Profile } from '../../types';

type LogRow = { id: string; actor_id: string; action: string; before: unknown; after: unknown; created_at: string };

/** Registro de cambios del panel. Solo admin (así lo permite la base). */
export function HistorySection({ tournaments, divisions, profiles }: {
  tournaments: Tournament[];
  divisions: Division[];
  profiles: Profile[];
}) {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(30);
  const [openId, setOpenId] = useState('');

  useEffect(() => {
    supabase.from('admin_audit_log').select('*').order('created_at', { ascending: false }).limit(limit)
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setRows((data ?? []) as LogRow[]);
      });
  }, [limit]);

  const names = {
    player: (id: string) => uiName(profiles.find(p => p.id === id)?.name) || '',
    tournament: (id: string) => tournaments.find(t => t.id === id)?.name ?? '',
    division: (id: string) => divisions.find(d => d.id === id)?.name ?? '',
  };

  if (error) return <p className="text-sm text-rose-700">No se pudo cargar el historial: {error}</p>;
  if (!rows) return <p className="text-sm text-gray-500">Cargando...</p>;
  if (rows.length === 0) return <p className="text-sm text-gray-500">Todavía no hay cambios.</p>;

  return (
    <div className="space-y-2">
      <ul className="space-y-1">
        {rows.map(row => {
          const { title, detail } = describeLog(row, names);
          const isOpen = openId === row.id;
          return (
            <li key={row.id} className="bg-white rounded-lg border border-gray-200 px-3 py-2">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? '' : row.id)}
                className="block w-full text-left">
                <span className="block text-sm font-semibold text-gray-800">{title}</span>
                {detail && <span className="block text-sm text-gray-600">{detail}</span>}
                <span className="block text-xs text-gray-500">
                  {names.player(row.actor_id) || '—'} ·{' '}
                  {new Date(row.created_at).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </button>
              {isOpen && (
                <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 text-[11px] text-gray-700">
                  {JSON.stringify({ antes: row.before, despues: row.after }, null, 2)}
                </pre>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length === limit && (
        <button type="button" onClick={() => setLimit(limit + 50)} className="text-sm font-semibold text-emerald-700">
          Ver más antiguos
        </button>
      )}
    </div>
  );
}
