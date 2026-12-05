import React, { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { describeAction, capacityWarning, type RegistrationPreview } from '../../lib/organizerUtils';
import { uiName, compareDivisions } from '../../lib/displayUtils';
import { PlayerPicker, fieldClass } from './PlayerPicker';
import type { Tournament, Division, Registration, Profile } from '../../types';

interface Props {
  tournaments: Tournament[];
  divisions: Division[];
  registrations: Registration[];
  profiles: Profile[];
  onDataChanged: () => Promise<void>;
}

const OPEN_STATUSES = ['active', 'upcoming', 'draft'];
const smallButton = 'text-xs font-semibold px-3 py-2 rounded-lg transition disabled:opacity-50';

export function PlayersSection({ tournaments, divisions, registrations, profiles, onDataChanged }: Props) {
  const open = tournaments
    .filter(t => OPEN_STATUSES.includes(t.status))
    .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99) || a.name.localeCompare(b.name, 'es'));

  const [tournamentId, setTournamentId] = useState(open[0]?.id ?? '');
  const [addDivisionId, setAddDivisionId] = useState('');
  const [openDivisionId, setOpenDivisionId] = useState('');
  const [movingId, setMovingId] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState('');
  const [busy, setBusy] = useState(false);

  const tournamentDivisions = divisions
    .filter(d => d.tournament_id === tournamentId)
    .sort(compareDivisions);

  const playerName = (reg: Registration) =>
    uiName(profiles.find(p => p.id === reg.profile_id)?.name) || '—';

  /** Ejecuta una acción, muestra el error de la BD si lo hay y recarga los datos. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      await onDataChanged();
    } catch (err: any) {
      alert(`No se pudo guardar: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw error;
    return data;
  };

  const handleAdd = (player: Profile) => {
    const division = tournamentDivisions.find(d => d.id === addDivisionId);
    if (!division) return;
    const others = registrations
      .filter(r => r.tournament_id === tournamentId && r.profile_id === player.id && r.division_id !== division.id)
      .map(r => divisions.find(d => d.id === r.division_id)?.name);
    const warnings = [
      others.length ? `Ojo: ya está inscrito en este torneo (${others.join(', ')}). Para cambiarlo usa "Mover".` : null,
      capacityWarning(division, registrations),
    ].filter(Boolean);
    const message = [`¿Inscribir a ${uiName(player.name)} en ${division.name}?`, ...warnings].join('\n\n');
    if (!window.confirm(message)) return;
    run(() => rpc('org_add_registration', {
      p_profile_id: player.id, p_tournament_id: tournamentId, p_division_id: division.id,
    }));
  };

  /** Vista previa en la BD, confirmación y luego mover o quitar. */
  const handleMoveOrRemove = (reg: Registration, destination?: Division) => run(async () => {
    const preview = (await rpc('org_preview_registration', { p_registration_id: reg.id })) as RegistrationPreview;
    const { allowed, message } = describeAction(destination ? 'move' : 'remove', playerName(reg), preview);
    if (!allowed) { alert(message); return; }

    const warning = destination ? capacityWarning(destination, registrations) : null;
    const target = destination
      ? `\n\nDestino: ${tournaments.find(t => t.id === destination.tournament_id)?.name} · ${destination.name}`
      : '';
    if (!window.confirm([message + target, warning].filter(Boolean).join('\n\n'))) return;

    const expected = preview.pending.map(m => m.match_id);
    if (destination) {
      await rpc('org_move_registration', {
        p_registration_id: reg.id,
        p_tournament_id: destination.tournament_id,
        p_division_id: destination.id,
        p_expected_pending: expected,
      });
    } else {
      await rpc('org_remove_registration', { p_registration_id: reg.id, p_expected_pending: expected });
    }
    setMovingId(null);
  });

  const handleStatus = (reg: Registration) => {
    const retired = reg.status === 'retired';
    if (!window.confirm(`¿${retired ? 'Reactivar' : 'Retirar'} a ${playerName(reg)}?`)) return;
    run(() => rpc('org_set_registration_status', {
      p_registration_id: reg.id, p_status: retired ? 'active' : 'retired',
    }));
  };

  const setCaptain = (d: Division, captainId: string | null) => {
    const who = captainId ? uiName(profiles.find(p => p.id === captainId)?.name) : '';
    if (!window.confirm(captainId ? `¿${who} como capitán de ${d.name}?` : `¿Dejar ${d.name} sin capitán?`)) return;
    run(() => rpc('org_save_division', {
      p_id: d.id, p_tournament_id: d.tournament_id, p_name: d.name, p_color: d.color || null,
      p_capacity: d.capacity ?? null,
      p_direct_promotion: d.direct_promotion_slots ?? 0, p_promotion_playoff: d.promotion_playoff_slots ?? 0,
      p_relegation_playoff: d.relegation_playoff_slots ?? 0, p_direct_relegation: d.direct_relegation_slots ?? 0,
      p_captain: captainId,
    }));
  };

  if (open.length === 0) {
    return <p className="text-sm text-gray-500">No hay torneos abiertos.</p>;
  }

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="text-xs text-gray-500">Torneo</span>
        <select
          value={tournamentId}
          onChange={e => { setTournamentId(e.target.value); setAddDivisionId(''); setMovingId(null); setOpenDivisionId(''); }}
          className={fieldClass}
        >
          {open.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
        <h3 className="text-sm font-bold text-gray-700">Inscribir jugador</h3>
        <select
          value={addDivisionId}
          onChange={e => setAddDivisionId(e.target.value)}
          aria-label="División donde inscribir"
          className={fieldClass}
        >
          <option value="">1. Elige la división...</option>
          {tournamentDivisions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {addDivisionId
          ? <PlayerPicker profiles={profiles} onPick={handleAdd} disabled={busy} />
          : <p className="text-xs text-gray-500">2. Luego busca al jugador. Debe tener cuenta en la web.</p>}
      </div>

      {tournamentDivisions.map(division => {
        const regs = registrations
          .filter(r => r.tournament_id === tournamentId && r.division_id === division.id && r.profile_id)
          .sort((a, b) =>
            Number(a.status === 'retired') - Number(b.status === 'retired') ||
            playerName(a).localeCompare(playerName(b), 'es'));
        const active = regs.filter(r => r.status !== 'retired').length;
        const isOpen = openDivisionId === division.id;

        return (
          <div key={division.id} className="bg-white rounded-xl p-4 border border-gray-200">
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => { setOpenDivisionId(isOpen ? '' : division.id); setMovingId(null); }}
                className="flex w-full items-center gap-2 text-left text-sm font-bold text-gray-800"
              >
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: division.color || '#6b7280' }} />
                {division.name}
                <span className="text-xs font-normal text-gray-500">
                  {active} activos{division.capacity ? ` / cupo ${division.capacity}` : ''}
                </span>
                <span className="ml-auto text-xs font-semibold text-emerald-700">{isOpen ? 'Ocultar' : 'Ver jugadores'}</span>
              </button>
            </h3>
            {isOpen && <div className="mt-3">
            <div className="mb-3 text-xs text-gray-500">
              <div className="flex items-center gap-2 pb-1">
                Capitán:
                <span className="text-sm font-semibold text-gray-800">
                  {uiName(profiles.find(p => p.id === division.captain_profile_id)?.name) || 'sin asignar'}
                </span>
                {division.captain_profile_id && (
                  <button type="button" disabled={busy} onClick={() => setCaptain(division, null)}
                    className="ml-auto text-xs text-rose-700 underline">
                    Quitar
                  </button>
                )}
              </div>
              <PlayerPicker profiles={profiles} disabled={busy} onPick={p => setCaptain(division, p.id)}
                placeholder={division.captain_profile_id ? 'Cambiar capitán: busca por nombre...' : 'Asignar capitán: busca por nombre...'} />
            </div>
            {regs.length === 0 && <p className="text-sm text-gray-500 italic">Sin jugadores.</p>}
            <ul className="space-y-1">
              {regs.map(reg => (
                <li key={reg.id} className="rounded-lg bg-gray-50 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex-1 min-w-[8rem] text-sm font-medium ${reg.status === 'retired' ? 'text-gray-500 line-through' : 'text-gray-800'}`}>
                      {playerName(reg)}
                    </span>
                    <button
                      disabled={busy}
                      onClick={() => { setMovingId(movingId === reg.id ? null : reg.id); setDestinationId(''); }}
                      className={`${smallButton} bg-gray-200 text-gray-700 hover:bg-gray-300`}
                    >
                      Mover
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => handleStatus(reg)}
                      className={`${smallButton} bg-gray-200 text-gray-700 hover:bg-amber-700 hover:text-white`}
                    >
                      {reg.status === 'retired' ? 'Reactivar' : 'Retirar'}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => handleMoveOrRemove(reg)}
                      className={`${smallButton} bg-rose-50 text-rose-700 hover:bg-rose-700 hover:text-white`}
                    >
                      Quitar
                    </button>
                  </div>
                  {movingId === reg.id && (
                    <div className="mt-2 flex flex-col sm:flex-row gap-2">
                      <select
                        value={destinationId}
                        onChange={e => setDestinationId(e.target.value)}
                        aria-label="División de destino"
                        className={fieldClass}
                      >
                        <option value="">Mover a...</option>
                        {open.map(t => (
                          <optgroup key={t.id} label={t.name}>
                            {divisions
                              .filter(d => d.tournament_id === t.id && d.id !== reg.division_id)
                              .sort(compareDivisions)
                              .map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      <button
                        disabled={busy || !destinationId}
                        onClick={() => handleMoveOrRemove(reg, divisions.find(d => d.id === destinationId))}
                        className={`${smallButton} bg-emerald-600 text-white hover:bg-emerald-700`}
                      >
                        Revisar y mover
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            </div>}
          </div>
        );
      })}
    </div>
  );
}
