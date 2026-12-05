import { describe, it, expect } from 'vitest';
import { isRegistrationOpen } from '../lib/organizerUtils';

describe('isRegistrationOpen', () => {
  const t = { status: 'active', registration_open: true, registration_deadline: '2026-12-10' };
  const at = (iso: string) => new Date(iso);

  it('incluye el día límite completo, en hora de Londres', () => {
    expect(isRegistrationOpen(t, at('2026-12-10T23:30:00Z'))).toBe(true);
    expect(isRegistrationOpen(t, at('2026-12-11T00:30:00Z'))).toBe(false);
    // en verano Londres va una hora adelante de UTC
    expect(isRegistrationOpen({ ...t, registration_deadline: '2026-06-10' }, at('2026-06-10T23:30:00Z'))).toBe(false);
  });

  it('requiere interruptor y torneo activo o próximo', () => {
    const now = at('2026-12-01T12:00:00Z');
    expect(isRegistrationOpen({ ...t, registration_open: false }, now)).toBe(false);
    expect(isRegistrationOpen({ ...t, status: 'finished' }, now)).toBe(false);
    expect(isRegistrationOpen({ ...t, status: 'upcoming', registration_deadline: null }, now)).toBe(true);
  });
});
