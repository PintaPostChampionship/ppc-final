-- Quita solo lo creado en la etapa 1. No toca inscripciones ni partidos.
-- OJO: borra la lista de organizadores y el registro de cambios; exportar antes si interesa.
drop trigger if exists guard_registration_move on public.tournament_registrations;
drop function if exists public._guard_registration_move();
drop function if exists public.org_add_registration(uuid,uuid,uuid);
drop function if exists public.org_preview_registration(uuid);
drop function if exists public.org_move_registration(uuid,uuid,uuid,uuid[]);
drop function if exists public.org_remove_registration(uuid,uuid[]);
drop function if exists public.org_set_registration_status(uuid,text);
drop function if exists public.org_add_organizer(uuid);
drop function if exists public.org_remove_organizer(uuid);
drop function if exists public._org_clear_pending(public.tournament_registrations,uuid[]);
drop function if exists public._org_check_division(uuid,uuid);
drop function if exists public._org_get_reg(uuid);
drop function if exists public._org_matches(public.tournament_registrations);
drop function if exists public._org_log(text,jsonb,jsonb);
drop function if exists public._org_require();
drop table if exists public.admin_audit_log;
-- las politicas dependen de is_admin(), no de is_organizer()
drop table if exists public.organizers;
drop function if exists public.is_organizer();
