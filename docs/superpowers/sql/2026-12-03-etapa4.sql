-- Organizadores, etapa 4: abrir y cerrar inscripciones.
-- Aplicado el 2026-12-03 (migracion organizadores_etapa4). Agrega 2 columnas, 2 funciones y 1 trigger. No borra nada ni cambia politicas.

alter table public.tournaments
  add column registration_open boolean not null default false,
  add column registration_deadline date;

-- Mantener lo que hoy funciona: los torneos activos siguen abiertos.
-- Forest Cup queda cerrada: su fecha limite (26/11) ya paso.
update public.tournaments set registration_open = true
where status = 'active' and id <> 'ce2b5e25-ff7b-4222-bf4c-c70aa8f5c6a2';

create function public.org_set_registration_window(p_tournament_id uuid, p_open boolean, p_deadline date) returns void
language plpgsql security definer set search_path = public as $$
declare _old public.tournaments; _new public.tournaments;
begin
  perform public._org_require();
  if p_open is null then raise exception 'Falta indicar si esta abierta'; end if;
  select * into _old from public.tournaments where id = p_tournament_id for update;
  if not found then raise exception 'El torneo no existe'; end if;
  if p_open and _old.status not in ('active','upcoming') then
    raise exception 'Solo se puede abrir la inscripcion en torneos activos o proximos';
  end if;
  update public.tournaments set registration_open = p_open, registration_deadline = p_deadline
  where id = p_tournament_id returning * into _new;
  perform public._org_log('set_registration_window', to_jsonb(_old), to_jsonb(_new));
end $$;

-- Los jugadores solo pueden inscribirse si esta abierta; los organizadores siempre.
create function public._guard_registration_window() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_organizer()
     and not exists (
       select 1 from public.tournaments t
       where t.id = new.tournament_id and t.registration_open and t.status in ('active','upcoming')
         and (t.registration_deadline is null
              or t.registration_deadline >= (now() at time zone 'Europe/London')::date)
     ) then
    raise exception 'Las inscripciones de este torneo estan cerradas';
  end if;
  return new;
end $$;

create trigger guard_registration_window before insert on public.tournament_registrations
for each row execute function public._guard_registration_window();

revoke execute on function public.org_set_registration_window(uuid,boolean,date) from public, anon;
grant execute on function public.org_set_registration_window(uuid,boolean,date) to authenticated;
revoke execute on function public._guard_registration_window() from public, anon, authenticated;

-- ROLLBACK:
-- drop trigger if exists guard_registration_window on public.tournament_registrations;
-- drop function if exists public._guard_registration_window();
-- drop function if exists public.org_set_registration_window(uuid,boolean,date);
-- alter table public.tournaments drop column if exists registration_open, drop column if exists registration_deadline;
