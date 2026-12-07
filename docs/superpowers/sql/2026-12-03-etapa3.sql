-- Organizadores, etapa 3: llaves knockout. Solo crea funciones nuevas.

-- Partidos de llave que ya no se pueden tocar.
create function public._org_bracket_locked(p_match_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(m.status not in ('scheduled','pending'), true)
      or exists (select 1 from public.match_sets s where s.match_id = m.id)
      or exists (select 1 from public.live_score_state l where l.match_id = m.id)
      or exists (select 1 from public.match_point_logs g where g.match_id = m.id)
  from public.matches m where m.id = p_match_id;
$$;

-- p_slots: p_size elementos en orden (1 vs 2, 3 vs 4...). NULL = pasa libre.
create function public.org_create_bracket(
  p_tournament_id uuid, p_division_id uuid, p_size int, p_slots uuid[], p_date date
) returns void
language plpgsql security definer set search_path = public as $$
declare
  _rounds constant text[] := array['F','SF','QF','R16','R32'];
  _level int; i int; _pos int; h uuid; a uuid; _player uuid; _next int; _created jsonb;
begin
  perform public._org_require();
  perform public._org_check_division(p_tournament_id, p_division_id);
  perform 1 from public.divisions where id = p_division_id for update;
  if not exists (select 1 from public.tournaments where id = p_tournament_id and format = 'knockout') then
    raise exception 'El torneo no es de eliminacion directa';
  end if;
  _level := array_position(array[2,4,8,16,32], p_size);
  if _level is null or coalesce(cardinality(p_slots), 0) <> p_size then raise exception 'Tamano de cuadro no valido'; end if;
  if p_date is null then raise exception 'Falta la fecha'; end if;
  if exists (select 1 from public.matches where tournament_id = p_tournament_id and division_id = p_division_id and knockout_round is not null) then
    raise exception 'Esta division ya tiene llaves';
  end if;
  if (select count(x) <> count(distinct x) from unnest(p_slots) x) then raise exception 'Hay jugadores repetidos'; end if;
  if exists (select 1 from unnest(p_slots) x where x is not null and not exists (
       select 1 from public.tournament_registrations r where r.profile_id = x and r.tournament_id = p_tournament_id
         and r.division_id = p_division_id and r.status = 'active')) then
    raise exception 'Hay jugadores que no estan inscritos y activos en la division';
  end if;

  for i in 1 .. p_size / 2 loop
    h := p_slots[2*i-1]; a := p_slots[2*i];
    if h is null and a is null then raise exception 'Un cruce no puede quedar vacio'; end if;
    if h is not null and a is not null then
      insert into public.matches(tournament_id, division_id, knockout_round, bracket_position,
        home_player_id, away_player_id, status, date, created_by)
      values (p_tournament_id, p_division_id, _rounds[_level], i, h, a, 'scheduled', p_date, auth.uid());
    elsif p_size = 2 then
      raise exception 'La final necesita dos jugadores';
    else
      -- pasa libre: entra directo a la ronda siguiente
      _player := coalesce(h, a);
      _next := (i + 1) / 2;
      if not exists (select 1 from public.matches where tournament_id = p_tournament_id and division_id = p_division_id
                     and knockout_round = _rounds[_level-1] and bracket_position = _next) then
        insert into public.matches(tournament_id, division_id, knockout_round, bracket_position, status, date, created_by)
        values (p_tournament_id, p_division_id, _rounds[_level-1], _next, 'pending', p_date, auth.uid());
      end if;
      update public.matches set
        home_player_id = case when i % 2 = 1 then _player else home_player_id end,
        away_player_id = case when i % 2 = 0 then _player else away_player_id end
      where tournament_id = p_tournament_id and division_id = p_division_id
        and knockout_round = _rounds[_level-1] and bracket_position = _next;
    end if;
  end loop;
  update public.matches set status = 'scheduled'
  where tournament_id = p_tournament_id and division_id = p_division_id and knockout_round is not null
    and status = 'pending' and home_player_id is not null and away_player_id is not null;

  select jsonb_agg(to_jsonb(m)) into _created from public.matches m
  where m.tournament_id = p_tournament_id and m.division_id = p_division_id and m.knockout_round is not null;
  perform public._org_log('create_bracket', null, _created);
end $$;

-- Cambia p_out por p_in. Si p_in ya esta en el cuadro, se intercambian.
create function public.org_swap_bracket_player(p_tournament_id uuid, p_division_id uuid, p_out uuid, p_in uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _ids uuid[]; _before jsonb; _after jsonb;
begin
  perform public._org_require();
  if p_out is null or p_in is null or p_out = p_in then raise exception 'Elige dos jugadores distintos'; end if;
  if not exists (select 1 from public.tournament_registrations r where r.profile_id = p_in
       and r.tournament_id = p_tournament_id and r.division_id = p_division_id and r.status = 'active') then
    raise exception 'El jugador nuevo no esta inscrito y activo en la division';
  end if;
  perform 1 from public.matches where tournament_id = p_tournament_id and division_id = p_division_id
    and knockout_round is not null for update;
  select array_agg(m.id), jsonb_agg(to_jsonb(m)) into _ids, _before from public.matches m
  where m.tournament_id = p_tournament_id and m.division_id = p_division_id and m.knockout_round is not null
    and (m.home_player_id in (p_out, p_in) or m.away_player_id in (p_out, p_in));
  if not exists (select 1 from public.matches where id = any(_ids) and p_out in (home_player_id, away_player_id)) then
    raise exception 'Ese jugador no esta en el cuadro';
  end if;
  if exists (select 1 from unnest(_ids) x where public._org_bracket_locked(x)) then
    raise exception 'Alguno de los jugadores ya jugo en este cuadro: no se puede cambiar';
  end if;
  update public.matches set
    home_player_id = case home_player_id when p_out then p_in when p_in then p_out else home_player_id end,
    away_player_id = case away_player_id when p_out then p_in when p_in then p_out else away_player_id end
  where id = any(_ids);
  select jsonb_agg(to_jsonb(m)) into _after from public.matches m where m.id = any(_ids);
  perform public._org_log('swap_bracket_player', _before, _after);
end $$;

-- Deshacer el cuadro, solo si no se ha jugado nada. Queda copia en el registro.
create function public.org_delete_bracket(p_tournament_id uuid, p_division_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _ids uuid[]; _before jsonb;
begin
  perform public._org_require();
  perform 1 from public.matches where tournament_id = p_tournament_id and division_id = p_division_id
    and knockout_round is not null for update;
  select array_agg(m.id), jsonb_agg(to_jsonb(m)) into _ids, _before from public.matches m
  join public.tournaments t on t.id = m.tournament_id and t.format = 'knockout'
  where m.tournament_id = p_tournament_id and m.division_id = p_division_id and m.knockout_round is not null;
  if _ids is null then raise exception 'No hay llaves que borrar'; end if;
  if exists (select 1 from unnest(_ids) x where public._org_bracket_locked(x)) then
    raise exception 'Ya hay partidos jugados o en vivo: no se puede borrar el cuadro';
  end if;
  delete from public.matches where id = any(_ids);
  perform public._org_log('delete_bracket', _before, null);
end $$;

revoke execute on function public._org_bracket_locked(uuid) from public, anon, authenticated;
revoke execute on function public.org_create_bracket(uuid,uuid,int,uuid[],date) from public, anon;
revoke execute on function public.org_swap_bracket_player(uuid,uuid,uuid,uuid) from public, anon;
revoke execute on function public.org_delete_bracket(uuid,uuid) from public, anon;
grant execute on function public.org_create_bracket(uuid,uuid,int,uuid[],date) to authenticated;
grant execute on function public.org_swap_bracket_player(uuid,uuid,uuid,uuid) to authenticated;
grant execute on function public.org_delete_bracket(uuid,uuid) to authenticated;

-- ROLLBACK:
-- drop function if exists public.org_create_bracket(uuid,uuid,int,uuid[],date);
-- drop function if exists public.org_swap_bracket_player(uuid,uuid,uuid,uuid);
-- drop function if exists public.org_delete_bracket(uuid,uuid);
-- drop function if exists public._org_bracket_locked(uuid);
