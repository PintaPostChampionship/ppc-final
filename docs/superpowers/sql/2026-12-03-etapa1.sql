-- Organizadores, etapa 1. Solo crea objetos nuevos; no cambia politicas ni borra datos.

create table public.organizers (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

alter table public.organizers enable row level security;
alter table public.admin_audit_log enable row level security;
create policy organizers_read_admin on public.organizers for select to authenticated using (public.is_admin());
create policy audit_read_admin on public.admin_audit_log for select to authenticated using (public.is_admin());

create function public.is_organizer() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
     and (public.is_admin() or exists (select 1 from public.organizers o where o.profile_id = auth.uid()));
$$;

create function public._org_require() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer() then raise exception 'No tienes permiso de organizador'; end if;
end $$;

create function public._org_log(p_action text, p_before jsonb, p_after jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.admin_audit_log(actor_id, action, before, after) values (auth.uid(), p_action, p_before, p_after);
$$;

-- Partidos del jugador en esa inscripcion; blocking = no se puede borrar.
create function public._org_matches(p_reg public.tournament_registrations)
returns table(match_id uuid, blocking boolean)
language sql stable security definer set search_path = public as $$
  select m.id,
         coalesce(m.status not in ('scheduled','pending'), true)
         or m.knockout_round is not null
         or exists (select 1 from public.match_sets s where s.match_id = m.id)
         or exists (select 1 from public.live_score_state l where l.match_id = m.id)
         or exists (select 1 from public.match_point_logs g where g.match_id = m.id)
  from public.matches m
  where m.tournament_id = p_reg.tournament_id
    and m.division_id = p_reg.division_id
    and (m.home_player_id = p_reg.profile_id or m.away_player_id = p_reg.profile_id);
$$;

create function public._org_get_reg(p_id uuid) returns public.tournament_registrations
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations;
begin
  select * into r from public.tournament_registrations where id = p_id for update;
  if not found then raise exception 'La inscripcion no existe'; end if;
  if r.profile_id is null then raise exception 'Las inscripciones historicas no se modifican'; end if;
  return r;
end $$;

create function public._org_check_division(p_tournament_id uuid, p_division_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.divisions d where d.id = p_division_id and d.tournament_id = p_tournament_id) then
    raise exception 'La division no pertenece a ese torneo';
  end if;
end $$;

-- Valida y quita los partidos pendientes; devuelve su copia para el registro.
create function public._org_clear_pending(p_reg public.tournament_registrations, p_expected uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare _ids uuid[]; _copy jsonb;
begin
  perform 1 from public.matches m where m.id in (select x.match_id from public._org_matches(p_reg) x) for update;
  if exists (select 1 from public._org_matches(p_reg) x where x.blocking) then
    raise exception 'Tiene partidos jugados, en vivo o de llaves: solo se puede retirar';
  end if;
  select coalesce(array_agg(x.match_id order by x.match_id), '{}') into _ids from public._org_matches(p_reg) x;
  if _ids is distinct from (select coalesce(array_agg(e order by e), '{}') from unnest(coalesce(p_expected, '{}')) e) then
    raise exception 'Los partidos cambiaron desde la vista previa; vuelve a revisar';
  end if;
  select coalesce(jsonb_agg(to_jsonb(m)), '[]') into _copy from public.matches m where m.id = any(_ids);
  delete from public.matches where id = any(_ids);
  return _copy;
end $$;

create function public.org_add_registration(p_profile_id uuid, p_tournament_id uuid, p_division_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations;
begin
  perform public._org_require();
  perform public._org_check_division(p_tournament_id, p_division_id);
  if exists (select 1 from public.tournament_registrations t
             where t.profile_id = p_profile_id and t.tournament_id = p_tournament_id and t.division_id = p_division_id) then
    raise exception 'El jugador ya esta inscrito en esa division';
  end if;
  insert into public.tournament_registrations(profile_id, tournament_id, division_id)
  values (p_profile_id, p_tournament_id, p_division_id) returning * into r;
  perform public._org_log('add_registration', null, to_jsonb(r));
  return r.id;
end $$;

create function public.org_preview_registration(p_registration_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations; _out jsonb;
begin
  perform public._org_require();
  r := public._org_get_reg(p_registration_id);
  select jsonb_build_object(
    'blocking', count(*) filter (where x.blocking),
    'pending', coalesce(jsonb_agg(jsonb_build_object(
        'match_id', m.id,
        'opponent', coalesce(p.name, 'Sin rival'),
        'status', m.status,
        'date', m.date)) filter (where not x.blocking), '[]'))
  into _out
  from public._org_matches(r) x
  join public.matches m on m.id = x.match_id
  left join public.profiles p
    on p.id = case when m.home_player_id = r.profile_id then m.away_player_id else m.home_player_id end;
  return _out;
end $$;

create function public.org_move_registration(p_registration_id uuid, p_tournament_id uuid, p_division_id uuid, p_expected_pending uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations; n public.tournament_registrations; _matches jsonb;
begin
  perform public._org_require();
  r := public._org_get_reg(p_registration_id);
  perform public._org_check_division(p_tournament_id, p_division_id);
  if exists (select 1 from public.tournament_registrations t
             where t.profile_id = r.profile_id and t.tournament_id = p_tournament_id and t.division_id = p_division_id) then
    raise exception 'El jugador ya esta inscrito en la division de destino';
  end if;
  _matches := public._org_clear_pending(r, p_expected_pending);
  update public.tournament_registrations set tournament_id = p_tournament_id, division_id = p_division_id
  where id = r.id returning * into n;
  perform public._org_log('move_registration', jsonb_build_object('registration', to_jsonb(r), 'matches', _matches), to_jsonb(n));
end $$;

create function public.org_remove_registration(p_registration_id uuid, p_expected_pending uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations; _matches jsonb;
begin
  perform public._org_require();
  r := public._org_get_reg(p_registration_id);
  _matches := public._org_clear_pending(r, p_expected_pending);
  delete from public.tournament_registrations where id = r.id;
  perform public._org_log('remove_registration', jsonb_build_object('registration', to_jsonb(r), 'matches', _matches), null);
end $$;

create function public.org_set_registration_status(p_registration_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.tournament_registrations; n public.tournament_registrations;
begin
  perform public._org_require();
  if p_status not in ('active','retired') then raise exception 'Estado no valido'; end if;
  r := public._org_get_reg(p_registration_id);
  update public.tournament_registrations set status = p_status where id = r.id returning * into n;
  perform public._org_log('set_registration_status', to_jsonb(r), to_jsonb(n));
end $$;

create function public.org_add_organizer(p_profile_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_organizer() and public.is_admin()) then raise exception 'Solo un admin puede hacer esto'; end if;
  insert into public.organizers(profile_id, added_by) values (p_profile_id, auth.uid()) on conflict do nothing;
  perform public._org_log('add_organizer', null, jsonb_build_object('profile_id', p_profile_id));
end $$;

create function public.org_remove_organizer(p_profile_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_organizer() and public.is_admin()) then raise exception 'Solo un admin puede hacer esto'; end if;
  delete from public.organizers where profile_id = p_profile_id;
  perform public._org_log('remove_organizer', jsonb_build_object('profile_id', p_profile_id), null);
end $$;

-- Un jugador no puede cambiarse de torneo o division (status si puede).
create function public._guard_registration_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.tournament_id is distinct from old.tournament_id
          or new.division_id is distinct from old.division_id
          or new.profile_id is distinct from old.profile_id)
     and not public.is_organizer() then
    raise exception 'Solo un organizador puede cambiar la division';
  end if;
  return new;
end $$;

create trigger guard_registration_move before update on public.tournament_registrations
for each row execute function public._guard_registration_move();

-- Permisos: nada para public/anon; los auxiliares (_) tampoco para authenticated.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and (p.proname like 'org\_%' or p.proname like '\_org\_%' or p.proname in ('is_organizer','_guard_registration_move'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if left(f.proname, 1) <> '_' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Semilla: Patrick Kohler (Javier y Ale ya son admin).
insert into public.organizers(profile_id) values ('63423627-6cac-4876-b6eb-6a39440a45dd');
