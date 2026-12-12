import { supabase } from './supabaseClient';

// Contadores de uso anónimos y agregados. Sin cookies, sin cuenta, sin eventos individuales:
// el servidor solo suma "cuántas veces se usó X hoy". El id de visitante es aleatorio,
// cambia cada día y no se vincula a ninguna cuenta.

export const USAGE_EVENTS = [
  'view_home', 'view_tournament', 'view_division', 'view_player', 'view_hall_of_fame',
  'view_historic', 'view_courts', 'view_scoreboard', 'view_admin',
  'admin_tab_progress', 'admin_tab_settings', 'admin_tab_manage', 'admin_tab_usage',
  'act_schedule_match', 'act_submit_result', 'act_availability_save', 'act_push_enable',
  'act_profile_save', 'act_theme_change', 'act_register', 'act_join_tournament', 'act_share_match',
] as const;
export type UsageEvent = typeof USAGE_EVENTS[number];

const VISITOR_KEY = 'ppc_usage_visitor';
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Id aleatorio que se renueva cada día (no permite seguir a nadie de un día a otro). */
export function getDailyVisitorId(): string {
  try {
    const raw = localStorage.getItem(VISITOR_KEY);
    if (raw) {
      const [day, id] = raw.split('|');
      if (day === today() && id) return id;
    }
    const id = randomId();
    localStorage.setItem(VISITOR_KEY, `${today()}|${id}`);
    return id;
  } catch {
    return randomId();
  }
}

function flush() {
  timer = null;
  if (queue.length === 0) return;
  const events = queue.slice(0, 20);
  queue = queue.slice(20);
  void supabase.rpc('track_usage', { p_visitor: getDailyVisitorId(), p_events: events }).then(
    () => {},
    () => {},
  );
  if (queue.length > 0) timer = setTimeout(flush, 1000);
}

/** Registra un evento de uso. Nunca lanza error ni bloquea la interfaz. */
export function track(event: UsageEvent): void {
  try {
    if (typeof window === 'undefined') return;
    if (navigator.doNotTrack === '1') return;
    queue.push(event);
    if (!timer) timer = setTimeout(flush, 3000);
  } catch {
    /* ignorar */
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && queue.length > 0) {
      if (timer) clearTimeout(timer);
      flush();
    }
  });
}
