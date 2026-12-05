import React, { useState } from 'react';
import { isRegistrationOpen } from '../../lib/organizerUtils';
import { fieldClass } from './PlayerPicker';
import type { Tournament } from '../../types';

/** Abrir o cerrar las inscripciones de un torneo. */
export function RegistrationWindow({ tournament, busy, onSave }: {
  tournament: Tournament;
  busy: boolean;
  onSave: (open: boolean, deadline: string | null) => Promise<boolean>;
}) {
  const [deadline, setDeadline] = useState(tournament.registration_deadline ?? '');
  const flag = !!tournament.registration_open;
  const open = isRegistrationOpen(tournament);
  const canOpen = ['active', 'upcoming'].includes(tournament.status);

  const save = (next: boolean, question: string) => {
    if (window.confirm(question)) onSave(next, deadline || null);
  };

  const status = open
    ? 'Abiertas'
    : flag && canOpen ? 'Cerradas (pasó la fecha límite)' : 'Cerradas';

  return (
    <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
      <h3 className="text-sm font-bold text-gray-700">
        Inscripciones
        <span className={`ml-2 text-xs font-semibold ${open ? 'text-emerald-700' : 'text-gray-500'}`}>{status}</span>
      </h3>
      {!canOpen ? (
        <p className="text-xs text-gray-500">Para abrirlas, guarda el torneo como "Próximo" o "Activo".</p>
      ) : (
        <>
          <label className="block text-xs text-gray-500">
            Último día para inscribirse (opcional)
            <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} className={fieldClass} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy}
              onClick={() => save(!flag, `¿${flag ? 'Cerrar' : 'Abrir'} las inscripciones de ${tournament.name}?`)}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
              {flag ? 'Cerrar inscripciones' : 'Abrir inscripciones'}
            </button>
            {deadline !== (tournament.registration_deadline ?? '') && (
              <button type="button" disabled={busy}
                onClick={() => save(flag, `¿Guardar la fecha límite de ${tournament.name}?`)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50">
                Guardar fecha
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
