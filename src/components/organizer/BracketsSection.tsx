import React, { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { bracketSize, randomDraw, validateSlots } from '../../lib/organizerUtils';
import { uiName, compareDivisions } from '../../lib/displayUtils';
import { fieldClass, PlayerField, PlayerPicker } from './PlayerPicker';
import type { Tournament, Division, Registration, Profile, Match } from '../../types';

interface Props {
  tournaments: Tournament[];
  divisions: Division[];
  registrations: Registration[];
  profiles: Profile[];
  matches: Match[];
  onDataChanged: () => Promise<void>;
}

const ROUNDS = ['R32', 'R16', 'QF', 'SF', 'F'];
const ROUND_LABELS: Record<string, string> = {
  R32: 'Ronda de 32', R16: 'Ronda de 16', QF: 'Cuartos', SF: 'Semifinales', F: 'Final',
};
const primaryButton =
  'px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50';
const secondaryButton =
  'px-4 py-2 text-sm font-semibold rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50';

export function BracketsSection({ tournaments, divisions, registrations, profiles, matches, onDataChanged }: Props) {
  const knockouts = tournaments.filter(
    t => t.format === 'knockout' && ['active', 'upcoming', 'draft'].includes(t.status),
  );

  const [tournamentId, setTournamentId] = useState(knockouts[0]?.id ?? '');
  const [divisionId, setDivisionId] = useState('');
  const [slots, setSlots] = useState<(string | null)[]>([]);
  const [date, setDate] = useState('');
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [busy, setBusy] = useState(false);

  const tournament = knockouts.find(t => t.id === tournamentId);
  const tournamentDivisions = divisions.filter(d => d.tournament_id === tournamentId).sort(compareDivisions);
  const bracket = matches.filter(m => m.tournament_id === tournamentId && m.knockout_round);
  // La web muestra un solo cuadro por torneo: si ya existe, se trabaja sobre su división.
  const activeDivisionId =
    bracket[0]?.division_id || divisionId || tournamentDivisions[0]?.id || '';

  const name = (id?: string | null) => uiName(profiles.find(p => p.id === id)?.name) || '—';
  const playerIds = registrations
    .filter(r => r.tournament_id === tournamentId && r.division_id === activeDivisionId &&
      r.profile_id && (r.status ?? 'active') === 'active')
    .map(r => r.profile_id as string)
    .sort((a, b) => name(a).localeCompare(name(b), 'es'));
  const size = bracketSize(playerIds.length);
  // Si cambian los inscritos, el sorteo anterior deja de servir.
  const draft: (string | null)[] =
    slots.length === size && slots.every(id => !id || playerIds.includes(id))
      ? slots
      : Array(size ?? 0).fill(null);
  const draftError = size ? validateSlots(draft, playerIds) : null;
  const matchDate = date || tournament?.start_date?.slice(0, 10) || '';
  const inBracket = [...new Set(bracket.flatMap(m => [m.home_player_id, m.away_player_id]).filter(Boolean))] as string[];

  const reset = () => { setSlots([]); setOutId(''); setInId(''); };

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(fn, args);
    if (error) throw error;
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      reset();
    } catch (err: any) {
      alert(`No se pudo guardar: ${err.message}`);
    } finally {
      await onDataChanged().catch(err => alert(`No se pudieron recargar los datos: ${err.message}`));
      setBusy(false);
    }
  };

  const target = { p_tournament_id: tournamentId, p_division_id: activeDivisionId };

  const create = () => {
    if (!window.confirm(`¿Crear las llaves de ${tournament?.name} con ${playerIds.length} jugadores?`)) return;
    run(() => rpc('org_create_bracket', { ...target, p_size: size, p_slots: draft, p_date: matchDate }));
  };

  const registrationOf = (id: string) =>
    registrations.find(r => r.tournament_id === tournamentId && r.division_id === activeDivisionId && r.profile_id === id);

  /** Inscribe (o reactiva) al jugador en la división del cuadro, si hace falta. */
  const ensureRegistered = async (id: string) => {
    const reg = registrationOf(id);
    if (!reg) await rpc('org_add_registration', { p_profile_id: id, ...target });
    else if (reg.status === 'retired') await rpc('org_set_registration_status', { p_registration_id: reg.id, p_status: 'active' });
  };

  const addPlayer = (id: string) => {
    if (playerIds.includes(id)) { alert(`${name(id)} ya está inscrito.`); return; }
    if (!window.confirm(`¿Inscribir a ${name(id)} en este torneo?`)) return;
    run(() => ensureRegistered(id));
  };

  const swap = () => {
    const exchange = inBracket.includes(inId);
    // Se revisa antes de inscribir a nadie; la base vuelve a comprobarlo.
    const locked = bracket.some(m =>
      [m.home_player_id, m.away_player_id].some(id => id === outId || id === inId) &&
      !['scheduled', 'pending'].includes(m.status));
    if (locked) { alert('Alguno de los dos ya jugó en este cuadro: no se puede cambiar.'); return; }
    const isNew = !playerIds.includes(inId);
    const question = exchange
      ? `¿Intercambiar de lugar a ${name(outId)} y ${name(inId)}?`
      : [
          `¿Sacar a ${name(outId)} del cuadro y poner a ${name(inId)}?`,
          isNew ? `${name(inId)} quedará inscrito en el torneo.` : '',
          `${name(outId)} quedará como retirado.`,
        ].filter(Boolean).join('\n\n');
    if (!window.confirm(question)) return;
    run(async () => {
      if (!exchange) await ensureRegistered(inId);
      await rpc('org_swap_bracket_player', { ...target, p_out: outId, p_in: inId });
      const outReg = registrationOf(outId);
      if (!exchange && outReg) {
        await rpc('org_set_registration_status', { p_registration_id: outReg.id, p_status: 'retired' });
      }
    });
  };

  const remove = () => {
    if (!window.confirm(`¿Borrar todas las llaves de ${tournament?.name}? Solo se puede si no se ha jugado nada.`)) return;
    run(() => rpc('org_delete_bracket', target));
  };

  if (knockouts.length === 0) {
    return (
      <p className="text-sm text-gray-500">
        No hay torneos de eliminación directa abiertos. Créalo en "Torneos".
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="text-xs text-gray-500">
          Torneo
          <select value={tournamentId} className={fieldClass}
            onChange={e => { setTournamentId(e.target.value); setDivisionId(''); setDate(''); reset(); }}>
            {knockouts.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          División
          <select value={activeDivisionId} disabled={bracket.length > 0} className={fieldClass}
            onChange={e => { setDivisionId(e.target.value); reset(); }}>
            {tournamentDivisions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
      </div>

      {tournamentDivisions.length === 0 ? (
        <p className="text-sm text-gray-500">Este torneo no tiene divisiones. Agrega una en "Torneos".</p>
      ) : bracket.length === 0 ? (
        <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
          <h3 className="text-sm font-bold text-gray-700">Armar llaves</h3>
          <PlayerPicker profiles={profiles} disabled={busy} onPick={p => addPlayer(p.id)}
            placeholder="¿Falta alguien? Búscalo para inscribirlo..." />
          {!size ? (
            <p className="text-sm text-gray-500">
              Se necesitan entre 2 y 32 inscritos activos (hay {playerIds.length}). Inscríbelos en "Jugadores".
            </p>
          ) : (
            <>
              <p className="text-xs text-gray-500">
                {playerIds.length} jugadores · cuadro de {size}
                {size > playerIds.length ? ` · ${size - playerIds.length} pasan libres la primera ronda` : ''}.
                Entran todos los inscritos activos.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className={secondaryButton}
                  onClick={() => setSlots(randomDraw(playerIds))}>
                  🎲 Sortear
                </button>
                <button type="button" disabled={busy} className={secondaryButton} onClick={() => setSlots([])}>
                  Limpiar
                </button>
              </div>
              <ul className="space-y-2">
                {Array.from({ length: size / 2 }, (_, cross) => (
                  <li key={cross} className="grid grid-cols-[1.5rem_1fr_1fr] items-center gap-2">
                    <span className="text-xs text-gray-500">{cross + 1}</span>
                    {[2 * cross, 2 * cross + 1].map(i => (
                      <PlayerField key={i} value={draft[i]}
                        profiles={profiles.filter(pr => playerIds.includes(pr.id) && (pr.id === draft[i] || !draft.includes(pr.id)))}
                        placeholder="Libre (buscar...)"
                        onChange={id => setSlots(draft.map((v, j) => (j === i ? id : v)))} />
                    ))}
                  </li>
                ))}
              </ul>
              <label className="block text-xs text-gray-500">
                Fecha de la primera ronda
                <input type="date" value={matchDate} onChange={e => setDate(e.target.value)} className={fieldClass} />
              </label>
              {draftError && <p className="text-xs text-amber-700">{draftError}</p>}
              <button type="button" disabled={busy || !!draftError || !matchDate} onClick={create} className={primaryButton}>
                Crear llaves
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
            <h3 className="text-sm font-bold text-gray-700">Cuadro actual</h3>
            <ul className="space-y-1">
              {[...bracket]
                .sort((a, b) =>
                  ROUNDS.indexOf(a.knockout_round!) - ROUNDS.indexOf(b.knockout_round!) ||
                  (a.bracket_position ?? 0) - (b.bracket_position ?? 0))
                .map(m => (
                  <li key={m.id} className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">
                    <span className="mr-2 text-xs text-gray-500">
                      {ROUND_LABELS[m.knockout_round!] ?? m.knockout_round} {m.bracket_position}
                    </span>
                    {m.home_player_id ? name(m.home_player_id) : 'Por definir'}
                    {' vs '}
                    {m.away_player_id ? name(m.away_player_id) : 'Por definir'}
                    {m.status === 'played' && <span className="ml-2 text-xs text-emerald-700">Jugado</span>}
                  </li>
                ))}
            </ul>
          </div>

          <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
            <h3 className="text-sm font-bold text-gray-700">Cambiar jugadores</h3>
            <p className="text-xs text-gray-500">
              Puedes elegir a cualquier jugador con cuenta; si no está inscrito, se inscribe y quien sale queda retirado.
              Si ya está en el cuadro, se intercambian. No se puede con quien ya jugó.
            </p>
            <div className="text-xs text-gray-500">
              1. Jugador a cambiar
              <PlayerField value={outId || null} profiles={profiles.filter(pr => inBracket.includes(pr.id))}
                placeholder="Buscar en el cuadro..." onChange={id => { setOutId(id ?? ''); setInId(''); }} />
            </div>
            <div className="text-xs text-gray-500">
              2. Quién toma su lugar
              <PlayerField value={inId || null} profiles={profiles.filter(pr => pr.id !== outId)}
                placeholder="Buscar jugador..." onChange={id => setInId(id ?? '')}
                tag={id => (inBracket.includes(id) ? 'en el cuadro' : '')} />
            </div>
            <button type="button" disabled={busy || !outId || !inId} onClick={swap} className={primaryButton}>
              Cambiar
            </button>
          </div>

          <button type="button" disabled={busy} onClick={remove}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-700 hover:text-white disabled:opacity-50">
            Borrar llaves
          </button>
        </>
      )}
    </div>
  );
}
