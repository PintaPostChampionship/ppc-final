import { describe, it, expect, beforeEach } from 'vitest';
import { THEMES, normalizeTheme, readTheme, saveTheme, applyTheme } from '../lib/theme';

describe('theme', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  it('hay tres temas y verde es el predeterminado', () => {
    expect(THEMES.map(t => t.id)).toEqual(['verde', 'azul', 'cafe']);
    expect(normalizeTheme(undefined)).toBe('verde');
    expect(normalizeTheme('rosa')).toBe('verde');
    expect(normalizeTheme('azul')).toBe('azul');
  });

  it('guarda y lee la elección', () => {
    saveTheme('cafe');
    expect(readTheme()).toBe('cafe');
  });

  it('aplica el tema en <html> y ajusta theme-color', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#000">';
    applyTheme('azul');
    expect(document.documentElement.dataset.theme).toBe('azul');
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe('#1d4ed8');
  });
});
