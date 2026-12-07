# Organizadores, etapa 1 (permisos y jugadores) — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (en la misma sesión).

**Goal:** que admins y organizadores inscriban, muevan, quiten y reactiven jugadores desde la web.

**Architecture:** toda escritura pasa por funciones `SECURITY DEFINER` en Supabase PPC que validan, aplican y registran. La web solo llama `supabase.rpc`. UI nueva en `src/components/organizer/`.

**Tech Stack:** React 19, TypeScript, Supabase (PostgreSQL), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-panel-organizadores-design.md`

## Global Constraints
- `profiles.role` no se modifica. Admin = organizador automático; invitados nunca.
- Mostrar el SQL a Javier y esperar su OK antes de aplicarlo. Rollback escrito antes. Nunca entre 21:30 y 22:30.
- Sin `DROP` de objetos existentes; no cambiar políticas RLS existentes.
- Commit, push y deploy solo si Javier lo pide.
- Textos en español. Estilo igual al de `AdminDashboard` (fondo slate). Usable en móvil.

## Review Focus
- Confirmación vieja: alguien carga un resultado entre la vista previa y el OK → la función rechaza, no borra nada.
- Partido con marcador en vivo (`live_score_state`) pero estado `scheduled` → cuenta como bloqueante, no se borra.
- Torneo knockout: un jugador con cruce asignado → no se mueve ni se quita (se verá en la etapa 3).
- Mover a una división de otro torneo distinto del `p_tournament_id` indicado → rechazado.
- Escritura que RLS o la función rechaza → el mensaje se ve en pantalla.

### Task 1: SQL de la etapa 1

**Files:** Create `docs/superpowers/sql/2026-12-03-etapa1.sql`, `...-etapa1-rollback.sql`, `...-etapa1-pruebas.sql`

**Interfaces (produce):**
- Tablas `organizers(profile_id uuid pk → profiles, added_by uuid, created_at timestamptz)` y `admin_audit_log(id bigint identity, actor_id uuid, action text, before jsonb, after jsonb, created_at timestamptz)`; RLS activo, sin políticas de escritura. `organizers`: lectura solo admins. Log: lectura solo admins.
- `is_organizer() → boolean`
- `org_add_registration(p_profile_id uuid, p_tournament_id uuid, p_division_id uuid) → uuid`
- `org_preview_registration(p_registration_id uuid) → jsonb` = `{"blocking": int, "pending": [{"match_id","opponent","status","date"}]}`
- `org_move_registration(p_registration_id uuid, p_tournament_id uuid, p_division_id uuid, p_expected_pending uuid[]) → void`
- `org_remove_registration(p_registration_id uuid, p_expected_pending uuid[]) → void`
- `org_set_registration_status(p_registration_id uuid, p_status text) → void` (`active` | `retired`)
- `org_add_organizer(p_profile_id uuid)`, `org_remove_organizer(p_profile_id uuid)` → void, solo admin.
- Trigger `BEFORE UPDATE` en `tournament_registrations`: si `auth.uid()` no es nulo, cambia `tournament_id` o `division_id` y no es organizador → error. (La app solo cambia `status` por su cuenta; el `upsert` de `App.tsx` ~l.3134 hay que confirmarlo antes.)
- Semilla: Patrick Kohler en `organizers` (Ale y Javier ya son admin).

**Reglas de las funciones:** `search_path=public`; `EXECUTE` revocado a `public` y `anon`, dado a `authenticated`; error en español. La división debe pertenecer al torneo. Registros de `historic_player_id` no se tocan. Partidos del jugador = mismo torneo y división, como local o visita. Bloqueante = `played`, `live`, con filas en `match_sets` o `live_score_state`, o con `knockout_round`. Si los pendientes actuales difieren de `p_expected_pending` → error. Los partidos y la inscripción quitados se guardan completos en `before`.

- [ ] Revisar el `upsert` de `App.tsx` ~l.3134 y confirmar que el trigger no lo rompe.
- [ ] Escribir las pruebas SQL: cada una en `begin; ... rollback;` simulando el usuario con `set_config('request.jwt.claims', ...)`. Casos: jugador normal e invitado rechazados; organizador inscribe; duplicado falla; división de otro torneo falla; con partido jugado no mueve ni quita; lista esperada vieja falla; mover deja registro; trigger impide a un jugador cambiar su división y permite cambiar `status`.
- [ ] Escribir SQL y rollback; mostrarlos a Javier y esperar OK.
- [ ] Aplicar con `apply_migration` y correr las pruebas; todas pasan y `get_advisors` no trae avisos nuevos de las funciones.

### Task 2: Lógica de cliente

**Files:** Create `src/lib/organizerUtils.ts`, `src/__tests__/organizerUtils.test.ts`

**Produces:**
- `type RegistrationPreview = { blocking: number; pending: { match_id: string; opponent: string; status: string; date: string | null }[] }`
- `describeAction(kind: 'move' | 'remove', player: string, preview: RegistrationPreview): { allowed: boolean; message: string }`
- `searchPlayers(profiles: Profile[], query: string): Profile[]` (nombre, apodo, email; sin tildes; máx. 20)
- `capacityWarning(division: Division, registrations: Registration[]): string | null` (cuenta solo `active`)

- [ ] Pruebas: `blocking: 1` → `allowed: false` y el mensaje sugiere "Retirar"; dos pendientes → el mensaje nombra ambos rivales; `searchPlayers(p, 'jose')` encuentra "José"; capacidad 2 con 2 activos y 1 retirado → aviso.
- [ ] Verlas fallar, implementar, `npm test` en verde.

### Task 3: Pestaña Gestión

**Files:** Create `src/components/organizer/OrganizerPanel.tsx`, `PlayersSection.tsx`, `OrganizersSection.tsx`; Modify `src/components/AdminDashboard.tsx` (props y pestañas, ~l.70-180), `src/App.tsx` (~l.1699 `canSeeDashboard`, ~l.7634 render)

**Produces:** `AdminDashboard` recibe `isOrganizer: boolean`, `isAdmin: boolean`, `onDataChanged: () => Promise<void>`.

- `isOrganizer` sale de `supabase.rpc('is_organizer')` al iniciar sesión; error o invitado → `false`. Se suma a `canSeeDashboard`.
- Pestaña "🛠️ Gestión" solo si `isOrganizer`; en ella se oculta el selector de torneo de la cabecera.
- Jugadores: elegir torneo (activos y próximos, liga y knockout) → lista por división con Mover, Retirar/Activar, Quitar; botón "Inscribir jugador" con buscador.
- Mover y Quitar: vista previa → diálogo con resumen → confirmar. Tras cada cambio, `onDataChanged()` recarga torneos, divisiones, inscripciones y partidos.
- Organizadores: solo `isAdmin`; lista, agregar y quitar.

- [ ] Implementar y cablear.
- [ ] `npm run build` y `npm test` sin errores.

### Task 4: Verificación

- [ ] En `npm run dev`, con Javier iniciando sesión: pestaña visible, pantalla de móvil, abrir una vista previa y cancelar.
- [ ] Prueba de escritura sobre un caso real que Javier elija (o inscripción de prueba en Calibraciones, quitada después).
- [ ] Jugador normal e invitado no ven la pestaña; un organizador no admin (Patrick) la ve.
- [ ] Informar; commit y deploy solo con OK.
