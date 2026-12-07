-- Organizadores, etapa 5: editar partidos + cierre de update_match_result a usuarios sin sesion.
-- Aplicado el 2026-12-05 (migracion organizadores_etapa5), pruebas OK. No cambia tablas, politicas ni datos.
-- Incluye todo lo de 2026-12-05-seguridad-resultados.sql (basta con aplicar este).

create or replace function public.update_match_result(p_match_id uuid, p_sets set_score[], p_had_pint boolean, p_pints_count integer)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_home_player_id uuid;
  v_away_player_id uuid;
  v_p1_sets_won int := 0;
  v_p2_sets_won int := 0;
  v_p1_games_won int := 0;
  v_p2_games_won int := 0;
  v_set public.set_score;
  v_role text;
  v_before jsonb;
  v_staff boolean;
begin
  select home_player_id, away_player_id into v_home_player_id, v_away_player_id
  from public.matches where id = p_match_id;

  select role into v_role from public.profiles where id = auth.uid();

  if auth.uid() is null
     or not (auth.uid() is not distinct from v_home_player_id
             or auth.uid() is not distinct from v_away_player_id
             or coalesce(v_role, '') = 'admin'
             or public.is_organizer()) then
    raise exception 'Only players involved in the match can edit the result.';
  end if;

  -- Si edita alguien que no juega el partido, queda en el historial con lo que habia antes.
  v_staff := auth.uid() is distinct from v_home_player_id and auth.uid() is distinct from v_away_player_id;
  if v_staff then
    select to_jsonb(m) || jsonb_build_object('sets', coalesce(
      (select jsonb_agg(to_jsonb(s) order by s.set_number) from public.match_sets s where s.match_id = m.id), '[]'::jsonb))
    into v_before from public.matches m where m.id = p_match_id;
  end if;

  delete from public.match_sets where match_id = p_match_id;

  foreach v_set in array p_sets loop
    insert into public.match_sets (match_id, set_number, p1_games, p2_games)
    values (p_match_id, v_set.set_number, v_set.p1_games, v_set.p2_games);
    v_p1_games_won := v_p1_games_won + v_set.p1_games;
    v_p2_games_won := v_p2_games_won + v_set.p2_games;
    if v_set.p1_games > v_set.p2_games then v_p1_sets_won := v_p1_sets_won + 1;
    elsif v_set.p2_games > v_set.p1_games then v_p2_sets_won := v_p2_sets_won + 1;
    end if;
  end loop;

  update public.matches set
    player1_sets_won = v_p1_sets_won,
    player2_sets_won = v_p2_sets_won,
    player1_games_won = v_p1_games_won,
    player2_games_won = v_p2_games_won,
    player1_had_pint = p_had_pint,
    player2_had_pint = p_had_pint,
    player1_pints = case when p_had_pint then p_pints_count else 0 end,
    player2_pints = case when p_had_pint then p_pints_count else 0 end
  where id = p_match_id;

  if v_staff then
    perform public._org_log('edit_match_result', v_before,
      (select to_jsonb(m) || jsonb_build_object('sets', to_jsonb(p_sets)) from public.matches m where m.id = p_match_id));
  end if;
end $$;

revoke execute on function public.update_match_result(uuid, set_score[], boolean, integer) from public, anon;
grant execute on function public.update_match_result(uuid, set_score[], boolean, integer) to authenticated, service_role;

create function public.org_set_match_schedule(
  p_match_id uuid, p_date date, p_time text, p_time_block text, p_location_id uuid, p_location_details text
) returns void language plpgsql security definer set search_path = public as $$
declare _old public.matches; _new public.matches;
begin
  perform public._org_require();
  if p_date is null then raise exception 'Falta la fecha'; end if;
  select * into _old from public.matches where id = p_match_id for update;
  if not found then raise exception 'El partido no existe'; end if;
  if _old.status not in ('pending','scheduled') then raise exception 'El partido ya no se puede reagendar'; end if;
  update public.matches set date = p_date, time = p_time, time_block = p_time_block,
    location_id = p_location_id, location_details = p_location_details
  where id = p_match_id returning * into _new;
  perform public._org_log('edit_match_schedule', to_jsonb(_old), to_jsonb(_new));
end $$;

-- Marca como jugado despues de update_match_result.
create function public.org_finish_match(p_match_id uuid, p_anecdote text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._org_require();
  if not exists (select 1 from public.match_sets where match_id = p_match_id) then
    raise exception 'Falta el resultado';
  end if;
  update public.matches set status = 'played', anecdote = nullif(trim(p_anecdote), '') where id = p_match_id;
  if not found then raise exception 'El partido no existe'; end if;
end $$;

revoke execute on function public.org_set_match_schedule(uuid,date,text,text,uuid,text) from public, anon;
revoke execute on function public.org_finish_match(uuid,text) from public, anon;
grant execute on function public.org_set_match_schedule(uuid,date,text,text,uuid,text) to authenticated;
grant execute on function public.org_finish_match(uuid,text) to authenticated;

-- ROLLBACK:
-- drop function if exists public.org_set_match_schedule(uuid,date,text,text,uuid,text);
-- drop function if exists public.org_finish_match(uuid,text);
-- update_match_result: volver a crearla sin is_organizer() ni historial (ver 2026-12-05-seguridad-resultados.sql)
