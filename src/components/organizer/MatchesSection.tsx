import React from 'react';
import { filterMatches, type MatchFilter } from '../../lib/historyUtils';
import { uiName, compareDivisions } from '../../lib/displayUtils';
import { PlayerField } from './PlayerPicker';
import { useRemembered } from './remember';
import type { Tournament, Division, Profile, Match } from '../../types';

interface Props {
  tournaments: Tournament[];
  divisions: Division[];
  profiles: Profile[];
  matches: Match[];
  onEditSchedule: (m: Match) => void;
  onEditResult: (m: Match) => void;
}

const PAGE = 30;
const button = 'text-xs font-semibold px-3 py-2 rounded-lg transition';
const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full border transition ${
    active ? 'bg-emerald-600 border-emerald-600 text-white font-semibold' : 'bg-white border-gray-300 text-gray-700 hover:border-emerald-400'
  }`;
const STATUSES: [MatchFilter['status'], string][] = [['unplayed', 'Sin jugar'], ['played', 'Jugados'], ['all', 'Todos']];

/** Buscar un partido y editar horario o resultado con las mismas ventanas de la web. */
export function MatchesSection({ tournaments, divisions, profiles, matches, onEditSchedule, onEditResult }: Props) {
  const open = tournaments
    .filter(t => ['active', 'upcoming', 'draft'].includes(t.status))
    .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
  const [filter, setFilter] = useRemembered<MatchFilter>('matches-filter', {
    tournamentId: open[0]?.id ?? '', divisionId: '', status: 'unplayed', playerId: '',
  });
  const [shown, setShown] = useRemembered('matches-shown', PAGE);
  const set = (patch: Partial<MatchFilter>) => { setFilter({ ...filter, ...patch }); setShown(PAGE); };

  const name = (id?: string | null) => (id ? uiName(profiles.find(p => p.id === id)?.name) || '—' : 'Por definir');
  const inTournament = matches.filter(m => m.tournament_id === filter.tournamentId);
  const players = new Set(inTournament.flatMap(m => [m.home_player_id, m.away_player_id]));
  // No se lista nada hasta elegir una división o un jugador.
  const chosen = !!(filter.divisionId || filter.playerId);
  const list = chosen ? filterMatches(matches, filter) : [];

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
        <div role="group" aria-label="Torneo" className="flex flex-wrap gap-2">
          {open.map(t => (
            <button key={t.id} type="button" aria-pressed={filter.tournamentId === t.id} className={chip(filter.tournamentId === t.id)}
              onClick={() => set({ tournamentId: t.id, divisionId: '', playerId: '' })}>
              {t.name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="División" className="flex flex-wrap gap-2 pt-3 border-t border-gray-100">
          {divisions.filter(d => d.tournament_id === filter.tournamentId).sort(compareDivisions).map(d => (
            <button key={d.id} type="button" aria-pressed={filter.divisionId === d.id} className={chip(filter.divisionId === d.id)}
              onClick={() => set({ divisionId: filter.divisionId === d.id ? '' : d.id })}>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color || '#6b7280' }} />
              {d.name}
            </button>
          ))}
        </div>
        <PlayerField value={filter.playerId || null} profiles={profiles.filter(p => players.has(p.id))}
          placeholder="...o busca un jugador por nombre" onChange={id => set({ playerId: id ?? '', divisionId: '' })} />
        <div role="group" aria-label="Estado" className="flex flex-wrap gap-2 pt-3 border-t border-gray-100">
          {STATUSES.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter.status === key} className={chip(filter.status === key)}
              onClick={() => set({ status: key })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-500">
        {chosen ? `${list.length} partido(s)` : 'Elige una división o busca un jugador para ver sus partidos.'}
      </p>
      <ul className="space-y-1">
        {list.slice(0, shown).map(m => (
          <li key={m.id} className="bg-white rounded-lg border border-gray-200 px-3 py-2 flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[12rem]">
              <p className="text-sm font-medium text-gray-800">{name(m.home_player_id)} vs {name(m.away_player_id)}</p>
              <p className="text-xs text-gray-500">
                {divisions.find(d => d.id === m.division_id)?.name}
                {m.date ? ` · ${m.date.slice(0, 10).split('-').reverse().join('/')}` : ''}
                {m.time ? ` ${m.time.slice(0, 5)}` : ''}
                {m.status === 'played' ? ` · Jugado ${m.player1_sets_won}-${m.player2_sets_won}` : ''}
              </p>
            </div>
            {m.status !== 'played' && (
              <button type="button" onClick={() => onEditSchedule(m)} className={`${button} bg-gray-200 text-gray-700 hover:bg-gray-300`}>
                Horario
              </button>
            )}
            {m.home_player_id && m.away_player_id && (
              <button type="button" onClick={() => onEditResult(m)} className={`${button} bg-emerald-600 text-white hover:bg-emerald-700`}>
                Resultado
              </button>
            )}
          </li>
        ))}
      </ul>
      {list.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="text-sm font-semibold text-emerald-700">
          Ver más
        </button>
      )}
    </div>
  );
}
