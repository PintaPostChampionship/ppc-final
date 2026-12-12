import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

type Row = { day: string; event: string; count: number };

const LABELS: Record<string, string> = {
  visit: 'Visitantes únicos',
  view_home: 'Inicio',
  view_tournament: 'Torneo',
  view_division: 'División',
  view_player: 'Ficha de jugador',
  view_hall_of_fame: 'Hall of Fame',
  view_historic: 'Históricos',
  view_courts: 'Canchas / clases',
  view_scoreboard: 'Marcador',
  view_admin: 'Dashboard Admin',
  admin_tab_progress: 'Admin: Progreso',
  admin_tab_settings: 'Admin: Ajustes',
  admin_tab_manage: 'Admin: Gestión',
  admin_tab_usage: 'Admin: Uso',
  act_schedule_match: 'Programar partido',
  act_submit_result: 'Subir resultado',
  act_availability_save: 'Guardar disponibilidad',
  act_push_enable: 'Activar notificaciones',
  act_profile_save: 'Guardar perfil',
  act_theme_change: 'Cambiar apariencia',
  act_register: 'Crear cuenta',
  act_join_tournament: 'Inscribirse a torneo',
  act_share_match: 'Compartir partido',
};

function Bars({ title, rows, max }: { title: string; rows: [string, number][]; max: number }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <h3 className="font-bold text-gray-800 mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">Sin datos todavía.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map(([name, n]) => (
            <li key={name} className="text-sm">
              <div className="flex justify-between text-gray-700">
                <span>{LABELS[name] || name}</span>
                <span className="font-semibold tabular-nums">{n}</span>
              </div>
              <div className="h-2 bg-gray-100 rounded">
                <div className="h-2 rounded bg-emerald-600" style={{ width: `${max ? Math.max(2, (n / max) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function UsagePanel() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError('');
    supabase.rpc('usage_overview', { p_days: days }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setError(error.message); return; }
      setRows((data?.days as Row[]) || []);
    });
    return () => { alive = false; };
  }, [days]);

  const { perDay, views, actions, totalVisits } = useMemo(() => {
    const r = rows || [];
    const perDay = new Map<string, number>();
    const totals = new Map<string, number>();
    for (const x of r) {
      if (x.event === 'visit') perDay.set(x.day, (perDay.get(x.day) || 0) + x.count);
      totals.set(x.event, (totals.get(x.event) || 0) + x.count);
    }
    const sorted = (prefix: string) =>
      [...totals.entries()].filter(([e]) => e.startsWith(prefix)).sort((a, b) => b[1] - a[1]);
    return {
      perDay: [...perDay.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      views: [...sorted('view_'), ...sorted('admin_tab_')],
      actions: sorted('act_'),
      totalVisits: totals.get('visit') || 0,
    };
  }, [rows]);

  const maxDay = Math.max(1, ...perDay.map(([, n]) => n));
  const maxView = Math.max(1, ...views.map(([, n]) => n));
  const maxAct = Math.max(1, ...actions.map(([, n]) => n));

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-gray-800">Uso de la web</h2>
          <p className="text-xs text-gray-600">Contadores anónimos: sin cuentas ni datos personales. Un visitante cuenta una vez por día.</p>
        </div>
        <select
          value={days}
          onChange={e => setDays(Number(e.target.value))}
          className="bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800"
        >
          <option value={7}>Últimos 7 días</option>
          <option value={30}>Últimos 30 días</option>
          <option value={90}>Últimos 90 días</option>
        </select>
      </div>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}
      {!rows && !error && <p className="text-sm text-gray-600">Cargando…</p>}

      {rows && (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="font-bold text-gray-800">Visitantes por día</h3>
              <span className="text-sm text-gray-700">Total (suma diaria): <b>{totalVisits}</b></span>
            </div>
            {perDay.length === 0 ? (
              <p className="text-sm text-gray-500">Sin datos todavía.</p>
            ) : (
              <div className="flex items-end gap-1 h-32">
                {perDay.map(([d, n]) => (
                  <div key={d} className="flex-1 min-w-[4px] flex flex-col justify-end h-full" title={`${d}: ${n}`}>
                    <div className="bg-emerald-600 rounded-t" style={{ height: `${(n / maxDay) * 100}%`, minHeight: 2 }} />
                  </div>
                ))}
              </div>
            )}
            {perDay.length > 0 && (
              <div className="flex justify-between text-xs text-gray-600 mt-1">
                <span>{perDay[0][0]}</span><span>{perDay[perDay.length - 1][0]}</span>
              </div>
            )}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Bars title="Secciones más vistas" rows={views} max={maxView} />
            <Bars title="Acciones realizadas" rows={actions} max={maxAct} />
          </div>
        </>
      )}
    </div>
  );
}
