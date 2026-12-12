import { useState } from 'react';
import { track } from '../lib/usage';
import { THEMES, applyTheme, readTheme, saveTheme, type ThemeId } from '../lib/theme';

/** Selector de color de la web (se guarda en este dispositivo). */
export function ThemePicker() {
  const [theme, setTheme] = useState<ThemeId>(readTheme);
  const pick = (id: ThemeId) => { setTheme(id); saveTheme(id); applyTheme(id); track('act_theme_change'); };

  return (
    <div className="flex items-center gap-3 px-4 py-2 mb-1" role="radiogroup" aria-label="Apariencia">
      <span className="text-sm font-medium text-white/70">Apariencia</span>
      <div className="ml-auto flex gap-2">
        {THEMES.map(t => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            aria-label={t.label}
            title={t.label}
            onClick={() => pick(t.id)}
            style={{ backgroundColor: t.color }}
            className={`h-6 w-6 rounded-full border-2 transition ${theme === t.id ? 'border-white scale-110' : 'border-white/30 hover:border-white/70'}`}
          />
        ))}
      </div>
    </div>
  );
}
