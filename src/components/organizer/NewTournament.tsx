import React, { useState } from 'react';
import {
  tournamentTemplate, validateDivisions, emptyDivision, type TemplateKind, type DivisionDraft,
} from '../../lib/tournamentTemplates';
import { fieldClass } from './PlayerPicker';
import type { Tournament, Division } from '../../types';

const KINDS: [TemplateKind, string, string][] = [
  ['men', 'Hombres', 'Liga por divisiones'],
  ['women', 'Mujeres', 'Liga por divisiones'],
  ['knockout', 'Knockout', 'Eliminación directa'],
  ['calibration', 'Calibraciones', 'Jugadores nuevos'],
];

export type NewTournamentData = {
  name: string;
  season: string;
  format: 'league' | 'knockout';
  sortOrder: number;
  startDate: string;
  leagueEndDate: string;
  endDate: string;
  divisions: DivisionDraft[];
};

/** Crear un torneo a partir de una plantilla. */
export function NewTournament({ tournaments, divisions, busy, onCreate }: {
  tournaments: Tournament[];
  divisions: Division[];
  busy: boolean;
  onCreate: (data: NewTournamentData) => void;
}) {
  const [kind, setKind] = useState<TemplateKind | null>(null);
  const [data, setData] = useState<NewTournamentData | null>(null);

  const choose = (next: TemplateKind) => {
    setKind(next);
    setData({ ...tournamentTemplate(next, tournaments, divisions), startDate: '', leagueEndDate: '', endDate: '' });
  };
  const set = (patch: Partial<NewTournamentData>) => setData(d => d && { ...d, ...patch });
  const setDivision = (i: number, patch: Partial<DivisionDraft>) =>
    setData(d => d && { ...d, divisions: d.divisions.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  const isLeague = kind === 'men' || kind === 'women';
  // En knockout la única división se llama como el torneo.
  const finalDivisions = data && kind === 'knockout'
    ? [{ ...data.divisions[0], name: data.name.trim() }]
    : data?.divisions ?? [];
  const error = data
    ? (!data.name.trim() ? 'Ponle un nombre al torneo.' : validateDivisions(finalDivisions))
    : null;

  const dateField = (key: 'startDate' | 'leagueEndDate' | 'endDate', label: string) => (
    <label className="text-xs text-gray-500">
      {label}
      <input type="date" required={key === 'startDate'} value={data![key]}
        onChange={e => set({ [key]: e.target.value })} className={fieldClass} />
    </label>
  );

  return (
    <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
      <h3 className="text-sm font-bold text-gray-700">¿Qué quieres crear?</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {KINDS.map(([key, label, hint]) => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => choose(key)}
            className={`rounded-lg border px-3 py-2 text-left transition ${
              kind === key ? 'border-emerald-600 bg-emerald-50' : 'border-gray-200 hover:border-emerald-400'
            }`}>
            <span className="block text-sm font-semibold text-gray-800">{label}</span>
            <span className="block text-xs text-gray-500">{hint}</span>
          </button>
        ))}
      </div>

      {data && (
        <form className="space-y-3" onSubmit={e => {
          e.preventDefault();
          if (!error) onCreate({ ...data, divisions: finalDivisions });
        }}>
          <label className="block text-xs text-gray-500">
            Nombre
            <input required value={data.name} className={fieldClass}
              placeholder={kind === 'knockout' ? 'Forest Cup Edición 2' : ''}
              onChange={e => set({
                name: e.target.value,
                ...(kind === 'knockout' ? { season: e.target.value.trim() } : {}),
              })} />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {dateField('startDate', 'Inicio')}
            {isLeague && dateField('leagueEndDate', 'Fin de la liga (opcional)')}
            {dateField('endDate', kind === 'calibration' ? 'Fin (opcional)' : 'Finales (opcional)')}
          </div>

          {kind === 'knockout' && (
            <label className="block text-xs text-gray-500">
              Cantidad de jugadores
              <select value={data.divisions[0].capacity} className={fieldClass}
                onChange={e => setDivision(0, { capacity: Number(e.target.value) })}>
                {[4, 8, 16, 32].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}

          {kind !== 'knockout' && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-500">Divisiones y cupos</h4>
              {data.divisions.map((d, i) => (
                <div key={i} className="flex items-center gap-2">
                  {isLeague ? (
                    <>
                      <input type="color" value={d.color} aria-label={`Color de la división ${i + 1}`}
                        onChange={e => setDivision(i, { color: e.target.value })}
                        className="h-[38px] w-10 shrink-0 rounded-lg border border-gray-300" />
                      <input value={d.name} aria-label={`Nombre de la división ${i + 1}`} placeholder="Nombre"
                        onChange={e => setDivision(i, { name: e.target.value })} className={fieldClass} />
                    </>
                  ) : (
                    <span className="flex-1 text-sm text-gray-800">{d.name.replace('Calibración ', '')}</span>
                  )}
                  <input type="number" min={1} value={d.capacity || ''} aria-label={`Cupos de ${d.name}`}
                    onChange={e => setDivision(i, { capacity: Number(e.target.value) })}
                    className={`${fieldClass} !w-20 shrink-0`} />
                  {isLeague && (
                    <button type="button" className="text-xs text-rose-700 underline"
                      onClick={() => set({ divisions: data.divisions.filter((_, j) => j !== i) })}>
                      Quitar
                    </button>
                  )}
                </div>
              ))}
              {isLeague && (
                <button type="button" className="text-sm font-semibold text-emerald-700"
                  onClick={() => set({ divisions: [...data.divisions, emptyDivision()] })}>
                  ➕ Agregar división
                </button>
              )}
            </div>
          )}

          <p className="text-xs text-gray-500">
            Se crea como borrador (oculto). Cuando esté listo, cambia su estado a "Próximo" o "Activo".
          </p>
          {error && <p className="text-xs text-amber-700">{error}</p>}
          <button type="submit" disabled={busy || !!error}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
            Crear torneo
          </button>
        </form>
      )}
    </div>
  );
}
