export type ThemeId = 'verde' | 'azul' | 'cafe';

export const THEMES: { id: ThemeId; label: string; color: string }[] = [
  { id: 'verde', label: 'Verde', color: '#146c54' },
  { id: 'azul', label: 'Azul', color: '#1d4ed8' },
  { id: 'cafe', label: 'Café', color: '#a8451f' },
];

const KEY = 'ppc_theme';

export const normalizeTheme = (v: unknown): ThemeId =>
  THEMES.some(t => t.id === v) ? (v as ThemeId) : 'verde';

export function readTheme(): ThemeId {
  try { return normalizeTheme(localStorage.getItem(KEY)); } catch { return 'verde'; }
}

export function saveTheme(id: ThemeId) {
  try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento */ }
}

/** Activa el tema en <html> y en el color de la barra del navegador. */
export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  const color = THEMES.find(t => t.id === id)!.color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}
