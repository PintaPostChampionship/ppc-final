-- No hace falta aplicarlo: incluido en 2026-12-05-etapa5.sql (ya aplicado).
-- Cierra update_match_result a usuarios sin sesion (antes, con auth.uid() NULL la comprobacion no saltaba).
-- Solo cambia la comprobacion de permiso, fija search_path y quita EXECUTE a public/anon.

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
begin
  select home_player_id, away_player_id into v_home_player_id, v_away_player_id
  from public.matches where id = p_match_id;

  select role into v_role from public.profiles where id = auth.uid();

  if auth.uid() is null
     or not (auth.uid() is not distinct from v_home_player_id
             or auth.uid() is not distinct from v_away_player_id
             or coalesce(v_role, '') = 'admin') then
    raise exception 'Only players involved in the match can edit the result.';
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
end $$;

revoke execute on function public.update_match_result(uuid, set_score[], boolean, integer) from public, anon;
grant execute on function public.update_match_result(uuid, set_score[], boolean, integer) to authenticated, service_role;

-- ROLLBACK: volver a crear la funcion con la comprobacion anterior
--   if (auth.uid() <> v_home_player_id and auth.uid() <> v_away_player_id and coalesce(v_role,'') <> 'admin')
--   y: grant execute on function public.update_match_result(uuid, set_score[], boolean, integer) to public, anon;
