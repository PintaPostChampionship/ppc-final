import React, { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { compareDivisions, uiName } from '../../lib/displayUtils';
import { fieldClass } from './PlayerPicker';
import { DivisionForm } from './DivisionForm';
import { RegistrationWindow } from './RegistrationWindow';
import { NewTournament, type NewTournamentData } from './NewTournament';
import type { Tournament, Division, Profile } from '../../types';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador (oculto)',
  upcoming: 'Próximo',
  active: 'Activo',
  finished: 'Terminado',
  completed: 'Terminado',
};

const emptyForm = {
  name: '', season: '', format: 'league', status: 'draft',
  start_date: '', league_end_date: '', end_date: '', sort_order: '0',
};

interface Props {
  tournaments: Tournament[];
  divisions: Division[];
  profiles: Profile[];
  onDataChanged: () => Promise<void>;
}

export function TournamentsSection({ tournaments, divisions, profiles, onDataChanged }: Props) {
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [openDivisionId, setOpenDivisionId] = useState('');
  const [showFinished, setShowFinished] = useState(false);
  const [busy, setBusy] = useState(false);

  const selected = tournaments.find(t => t.id === selectedId);
  const sorted = [...tournaments].sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
  const isFinished = (t: Tournament) => t.status === 'finished' || t.status === 'completed';
  const listed = [
    ...sorted.filter(t => !isFinished(t)),
    // Solo los últimos terminados, para no llenar la lista.
    ...(showFinished ? sorted.filter(isFinished).slice(0, 6) : []),
  ];
  const selectedDivisions = divisions.filter(d => d.tournament_id === selectedId).sort(compareDivisions);
  const set = (key: keyof typeof emptyForm, value: string) => setForm(f => ({ ...f, [key]: value }));

  const choose = (id: string) => {
    const t = tournaments.find(x => x.id === id);
    setSelectedId(id);
    setCreating(false);
    setOpenDivisionId('');
    setForm(t ? {
      name: t.name,
      season: t.season ?? '',
      format: t.format ?? 'league',
      status: t.status,
      start_date: t.start_date ?? '',
      league_end_date: t.league_end_date ?? '',
      end_date: t.end_date ?? '',
      sort_order: String(t.sort_order ?? 0),
    } : emptyForm);
  };

  /** Llama a la función de la BD, muestra su error y recarga. */
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (err: any) {
      alert(`No se pudo guardar: ${err.message}`);
      return false;
    } finally {
      await onDataChanged().catch(err => alert(`No se pudieron recargar los datos: ${err.message}`));
      setBusy(false);
    }
  };

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  };

  const saveTournament = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const question = [
      `¿Guardar los cambios de "${form.name}"?`,
      form.status !== selected.status && form.status !== 'draft'
        ? `Quedará visible como "${STATUS_LABELS[form.status]}".` : '',
    ].filter(Boolean).join('\n\n');
    if (!window.confirm(question)) return;
    run(() => rpc('org_save_tournament', {
      p_id: selected.id,
      p_name: form.name,
      p_season: form.season || null,
      p_format: form.format,
      p_status: form.status,
      p_start_date: form.start_date || null,
      p_league_end_date: form.league_end_date || null,
      p_end_date: form.end_date || null,
      p_sort_order: Number(form.sort_order) || 0,
    }));
  };

  const createTournament = (data: NewTournamentData) => {
    const summary = data.divisions.map(d => `• ${d.name} (${d.capacity})`).join('\n');
    if (!window.confirm(`¿Crear "${data.name.trim()}" como borrador?\n\n${summary}`)) return;
    run(async () => {
      const id = (await rpc('org_save_tournament', {
        p_id: null,
        p_name: data.name,
        p_season: data.season || null,
        p_format: data.format,
        p_status: 'draft',
        p_start_date: data.startDate,
        p_league_end_date: data.leagueEndDate || null,
        p_end_date: data.endDate || null,
        p_sort_order: data.sortOrder,
      })) as string;
      // Desde aquí el torneo existe: queda abierto para corregir si falla una división.
      setSelectedId(id);
      setCreating(false);
      setForm({
        name: data.name.trim(), season: data.season, format: data.format, status: 'draft',
        start_date: data.startDate, league_end_date: data.leagueEndDate, end_date: data.endDate,
        sort_order: String(data.sortOrder),
      });
      for (const d of data.divisions) {
        await rpc('org_save_division', {
          p_id: null, p_tournament_id: id, p_name: d.name, p_color: d.color, p_capacity: d.capacity,
          p_direct_promotion: d.direct_promotion_slots, p_promotion_playoff: d.promotion_playoff_slots,
          p_relegation_playoff: d.relegation_playoff_slots, p_direct_relegation: d.direct_relegation_slots,
          p_captain: null,
        });
      }
    });
  };

  const deleteDivision = (d: Division) => {
    if (!window.confirm(`¿Borrar la división ${d.name}? Solo se puede si no tiene inscritos ni partidos.`)) return;
    run(() => rpc('org_delete_division', { p_id: d.id }));
  };

  const saveDivision = (args: Record<string, unknown>) => run(() => rpc('org_save_division', args));

  const dateField = (key: 'start_date' | 'league_end_date' | 'end_date', label: string) => (
    <label className="text-xs text-gray-500">
      {label}
      <input type="date" required={key === 'start_date'} value={form[key]}
        onChange={e => set(key, e.target.value)} className={fieldClass} />
    </label>
  );

  return (
    <div className="space-y-4">
      <button type="button" onClick={() => { choose(''); setCreating(true); }}
        className="w-full sm:w-auto px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
        ➕ Nuevo torneo
      </button>

      <label className="block text-xs text-gray-500">
        O edita uno existente
        <select value={selectedId} onChange={e => choose(e.target.value)} className={fieldClass}>
          <option value="">Elige un torneo...</option>
          {listed.map(t => (
            <option key={t.id} value={t.id}>{t.name} — {STATUS_LABELS[t.status] ?? t.status}</option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs text-gray-500">
        <input type="checkbox" checked={showFinished}
          onChange={e => { setShowFinished(e.target.checked); if (!e.target.checked && selected && isFinished(selected)) choose(''); }} />
        Incluir los últimos terminados
      </label>

      {creating && !selected && (
        <NewTournament tournaments={tournaments} divisions={divisions} busy={busy} onCreate={createTournament} />
      )}

      {selected && (
      <form onSubmit={saveTournament} className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
        <h3 className="text-sm font-bold text-gray-700">Datos del torneo</h3>
        <label className="block text-xs text-gray-500">
          Nombre
          <input required value={form.name} onChange={e => set('name', e.target.value)} className={fieldClass}
            placeholder="PPC Edición 7" />
          <span className="block mt-1">
            Para que salga en el dashboard, el Salón de la Fama y calibraciones usa: "PPC Edición N", "WPPC Edición N" o "Calibraciones …".
          </span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-gray-500">
            Temporada
            <input value={form.season} onChange={e => set('season', e.target.value)} className={fieldClass} />
          </label>
          <label className="text-xs text-gray-500">
            Tipo
            <select value={form.format} onChange={e => set('format', e.target.value)} className={fieldClass}>
              <option value="league">Liga</option>
              <option value="knockout">Eliminación directa</option>
            </select>
          </label>
          <label className="text-xs text-gray-500">
            Estado
            <select value={form.status} onChange={e => set('status', e.target.value)} className={fieldClass}>
              {['draft', 'upcoming', 'active', form.status === 'completed' ? 'completed' : 'finished'].map(s => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-gray-500">
            Orden en la web (menor va primero)
            <input type="number" value={form.sort_order} onChange={e => set('sort_order', e.target.value)} className={fieldClass} />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {dateField('start_date', 'Inicio')}
          {dateField('league_end_date', 'Fin de la liga')}
          {dateField('end_date', 'Finales')}
        </div>
        <button type="submit" disabled={busy}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
          Guardar torneo
        </button>
      </form>
      )}

      {selected && (
        <RegistrationWindow key={selected.id} tournament={selected} busy={busy}
          onSave={(open, deadline) => run(() => rpc('org_set_registration_window', {
            p_tournament_id: selected.id, p_open: open, p_deadline: deadline,
          }))} />
      )}

      {selected && (
        <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
          <h3 className="text-sm font-bold text-gray-700">Divisiones</h3>
          {selectedDivisions.map(d => (
            <div key={d.id} className="rounded-lg bg-gray-50 px-3 py-2">
              <button type="button" onClick={() => setOpenDivisionId(openDivisionId === d.id ? '' : d.id)}
                aria-expanded={openDivisionId === d.id}
                className="flex w-full items-center gap-2 text-sm font-medium text-gray-800">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: d.color || '#6b7280' }} />
                {d.name}
                <span className="text-xs font-normal text-gray-500">
                  cupo {d.capacity ?? '—'} · cap. {uiName(profiles.find(p => p.id === d.captain_profile_id)?.name) || 'sin asignar'}
                </span>
                <span className="ml-auto text-xs text-emerald-700">{openDivisionId === d.id ? 'Cerrar' : 'Editar'}</span>
              </button>
              {openDivisionId === d.id && (
                <div className="mt-3">
                  <DivisionForm tournamentId={selected.id} division={d} profiles={profiles} busy={busy}
                    onSave={saveDivision} onDelete={() => deleteDivision(d)} />
                </div>
              )}
            </div>
          ))}
          <div className="pt-3 border-t border-gray-200">
            <h4 className="text-xs font-bold text-gray-500 mb-2">Nueva división</h4>
            <DivisionForm key={selected.id} tournamentId={selected.id} profiles={profiles} busy={busy} onSave={saveDivision} />
          </div>
        </div>
      )}
    </div>
  );
}
