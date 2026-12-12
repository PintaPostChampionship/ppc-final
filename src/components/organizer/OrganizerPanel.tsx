import React from 'react';
import { PlayersSection } from './PlayersSection';
import { TournamentsSection } from './TournamentsSection';
import { OrganizersSection } from './OrganizersSection';
import { BracketsSection } from './BracketsSection';
import { MatchesSection } from './MatchesSection';
import { HistorySection } from './HistorySection';
import { PlayerDivision } from './PlayerPicker';
import { useRemembered } from './remember';
import { currentDivisionName } from '../../lib/organizerUtils';
import type { Tournament, Division, Registration, Profile, Match } from '../../types';

interface Props {
  tournaments: Tournament[];
  divisions: Division[];
  registrations: Registration[];
  profiles: Profile[];
  matches: Match[];
  isAdmin: boolean;
  onDataChanged: () => Promise<void>;
  onEditSchedule: (m: Match) => void;
  onEditResult: (m: Match) => void;
}

type Section = 'players' | 'tournaments' | 'brackets' | 'matches' | 'organizers' | 'history';

export function OrganizerPanel({ isAdmin, profiles, matches, onEditSchedule, onEditResult, ...rest }: Props) {
  const [section, setSection] = useRemembered<Section>('section', 'players');
  // Organizadores e historial son de admin: la base solo se lo permite a admin.
  const sections: [Section, string][] = [
    ['players', 'Jugadores'],
    ['tournaments', 'Torneos'],
    ['brackets', 'Llaves'],
    ['matches', 'Partidos'],
    ...(isAdmin
      ? ([['organizers', 'Organizadores'], ['history', 'Historial']] as [Section, string][])
      : []),
  ];
  const divisionOf = (id: string) => currentDivisionName(id, rest.registrations, rest.tournaments, rest.divisions);

  return (
    <PlayerDivision.Provider value={divisionOf}>
      <div className="flex flex-wrap gap-2 mb-4">
        {sections.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setSection(key)}
            className={`px-4 py-2 text-sm font-semibold rounded-full border transition ${
              section === key
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'border-gray-300 text-gray-500 hover:text-emerald-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {!isAdmin && (
        <p className="mb-4 text-xs text-gray-600">
          Los torneos finalizados son de solo lectura para organizadores: solo un admin puede modificarlos.
        </p>
      )}
      {section === 'players' && <PlayersSection profiles={profiles} {...rest} />}
      {section === 'tournaments' && <TournamentsSection profiles={profiles} {...rest} />}
      {section === 'brackets' && <BracketsSection profiles={profiles} matches={matches} {...rest} />}
      {section === 'matches' && (
        <MatchesSection profiles={profiles} matches={matches} tournaments={rest.tournaments} divisions={rest.divisions}
          onEditSchedule={onEditSchedule} onEditResult={onEditResult} />
      )}
      {section === 'organizers' && isAdmin && <OrganizersSection profiles={profiles} />}
      {section === 'history' && isAdmin && (
        <HistorySection profiles={profiles} tournaments={rest.tournaments} divisions={rest.divisions} />
      )}
    </PlayerDivision.Provider>
  );
}
