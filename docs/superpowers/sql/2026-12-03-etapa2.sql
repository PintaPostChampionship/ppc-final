-- Organizadores, etapa 2: crear y editar torneos y divisiones.
-- Solo crea funciones nuevas; no cambia tablas, politicas ni datos.

create function public.org_save_tournament(
  p_id uuid, p_name text, p_season text, p_format text, p_status text,
  p_start_date date, p_league_end_date date, p_end_date date, p_sort_order int
) returns uuid
language plpgsql security definer set search_path = public as $$
declare _old public.tournaments; _new public.tournaments;
begin
  perform public._org_require();
  if coalesce(trim(p_name), '') = '' then raise exception 'Falta el nombre'; end if;
  if p_format is null or p_format not in ('league','knockout') then raise exception 'Formato no valido'; end if;
  if p_status is null or p_status not in ('draft','upcoming','active','finished','completed') then raise exception 'Estado no valido'; end if;
  if p_start_date is null then raise exception 'Falta la fecha de inicio'; end if;
  if p_league_end_date < p_start_date or p_end_date < p_start_date then
    raise exception 'Las fechas de fin no pueden ser anteriores al inicio';
  end if;
  if exists (select 1 from public.tournaments t where lower(t.name) = lower(trim(p_name)) and t.id is distinct from p_id) then
    raise exception 'Ya existe un torneo con ese nombre';
  end if;

  if p_id is null then
    insert into public.tournaments(name, season, format, status, start_date, league_end_date, end_date, sort_order)
    values (trim(p_name), p_season, p_format, p_status, p_start_date, p_league_end_date, p_end_date, coalesce(p_sort_order, 0))
    returning * into _new;
  else
    select * into _old from public.tournaments where id = p_id for update;
    if not found then raise exception 'El torneo no existe'; end if;
    if _old.format <> p_format and exists (select 1 from public.matches m where m.tournament_id = p_id) then
      raise exception 'No se puede cambiar el formato: el torneo ya tiene partidos';
    end if;
    update public.tournaments set name = trim(p_name), season = p_season, format = p_format, status = p_status,
      start_date = p_start_date, league_end_date = p_league_end_date, end_date = p_end_date,
      sort_order = coalesce(p_sort_order, 0)
    where id = p_id returning * into _new;
  end if;
  perform public._org_log('save_tournament', case when p_id is null then null else to_jsonb(_old) end, to_jsonb(_new));
  return _new.id;
end $$;

create function public.org_save_division(
  p_id uuid, p_tournament_id uuid, p_name text, p_color text, p_capacity int,
  p_direct_promotion int, p_promotion_playoff int, p_relegation_playoff int, p_direct_relegation int,
  p_captain uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare _old public.divisions; _new public.divisions;
begin
  perform public._org_require();
  if coalesce(trim(p_name), '') = '' then raise exception 'Falta el nombre de la division'; end if;
  if p_color is not null and p_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Color no valido'; end if;
  if p_capacity < 1 then raise exception 'El cupo debe ser mayor que cero'; end if;
  if not exists (select 1 from public.tournaments where id = p_tournament_id) then raise exception 'El torneo no existe'; end if;
  if exists (select 1 from public.divisions d where d.tournament_id = p_tournament_id
             and lower(d.name) = lower(trim(p_name)) and d.id is distinct from p_id) then
    raise exception 'Ya existe una division con ese nombre en el torneo';
  end if;

  if p_id is null then
    insert into public.divisions(tournament_id, name, color, capacity, direct_promotion_slots,
      promotion_playoff_slots, relegation_playoff_slots, direct_relegation_slots, captain_profile_id)
    values (p_tournament_id, trim(p_name), p_color, p_capacity, coalesce(p_direct_promotion, 0),
      coalesce(p_promotion_playoff, 0), coalesce(p_relegation_playoff, 0), coalesce(p_direct_relegation, 0), p_captain)
    returning * into _new;
  else
    select * into _old from public.divisions where id = p_id and tournament_id = p_tournament_id for update;
    if not found then raise exception 'La division no pertenece a ese torneo'; end if;
    update public.divisions set name = trim(p_name), color = p_color, capacity = p_capacity,
      direct_promotion_slots = coalesce(p_direct_promotion, 0), promotion_playoff_slots = coalesce(p_promotion_playoff, 0),
      relegation_playoff_slots = coalesce(p_relegation_playoff, 0), direct_relegation_slots = coalesce(p_direct_relegation, 0),
      captain_profile_id = p_captain
    where id = p_id returning * into _new;
  end if;
  perform public._org_log('save_division', case when p_id is null then null else to_jsonb(_old) end, to_jsonb(_new));
  return _new.id;
end $$;

create function public.org_delete_division(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _old public.divisions;
begin
  perform public._org_require();
  select * into _old from public.divisions where id = p_id for update;
  if not found then raise exception 'La division no existe'; end if;
  if exists (select 1 from public.tournament_registrations where division_id = p_id)
     or exists (select 1 from public.matches where division_id = p_id) then
    raise exception 'La division tiene inscritos o partidos: no se puede borrar';
  end if;
  delete from public.divisions where id = p_id;
  perform public._org_log('delete_division', to_jsonb(_old), null);
end $$;

revoke execute on function public.org_save_tournament(uuid,text,text,text,text,date,date,date,int) from public, anon;
revoke execute on function public.org_save_division(uuid,uuid,text,text,int,int,int,int,int,uuid) from public, anon;
revoke execute on function public.org_delete_division(uuid) from public, anon;
grant execute on function public.org_save_tournament(uuid,text,text,text,text,date,date,date,int) to authenticated;
grant execute on function public.org_save_division(uuid,uuid,text,text,int,int,int,int,int,uuid) to authenticated;
grant execute on function public.org_delete_division(uuid) to authenticated;

-- ROLLBACK:
-- drop function if exists public.org_save_tournament(uuid,text,text,text,text,date,date,date,int);
-- drop function if exists public.org_save_division(uuid,uuid,text,text,int,int,int,int,int,uuid);
-- drop function if exists public.org_delete_division(uuid);
