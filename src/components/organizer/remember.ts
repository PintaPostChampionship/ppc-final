import { useState } from 'react';

// Recuerda la pestaña y los filtros al volver de un modal (el panel se desmonta).
const memory = new Map<string, unknown>();

export function useRemembered<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  const set = (next: T) => { memory.set(key, next); setValue(next); };
  return [value, set] as const;
}
