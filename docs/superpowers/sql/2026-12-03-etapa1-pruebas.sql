-- Pruebas. Termina SIEMPRE con una excepcion para que todo se deshaga.
-- Exito = error "PRUEBAS_OK". Cualquier otro mensaje es un fallo.
do $$
declare
  admin_id uuid; org_id uuid := '63423627-6cac-4876-b6eb-6a39440a45dd';
  p1 uuid; p2 uuid; t uuid; t2 uuid; d1 uuid; d2 uuid; dx uuid; reg uuid; m uuid; n int;
begin
  select id into admin_id from public.profiles where role = 'admin' and name = 'Javier Fones';
  select id into p1 from public.profiles where role = 'player' and id <> org_id order by id limit 1;
  select id into p2 from public.profiles where role = 'player' and id not in (org_id, p1) order by id limit 1;
  insert into public.tournaments(name, season, start_date, status, format) values ('ZZ prueba', 'zz', current_date, 'draft', 'league') returning id into t;
  insert into public.tournaments(name, season, start_date, status, format) values ('ZZ prueba 2', 'zz', current_date, 'draft', 'league') returning id into t2;
  insert into public.divisions(tournament_id, name) values (t, 'A') returning id into d1;
  insert into public.divisions(tournament_id, name) values (t, 'B') returning id into d2;
  insert into public.divisions(tournament_id, name) values (t2, 'X') returning id into dx;

  -- jugador normal rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', p1)::text, true);
  begin perform public.org_add_registration(p2, t, d1); raise exception 'FALLO: jugador pudo inscribir';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  -- invitado rechazado
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'is_anonymous', true)::text, true);
  if public.is_organizer() then raise exception 'FALLO: invitado es organizador'; end if;

  -- organizador inscribe; duplicado y division ajena fallan
  perform set_config('request.jwt.claims', json_build_object('sub', org_id)::text, true);
  reg := public.org_add_registration(p1, t, d1);
  begin perform public.org_add_registration(p1, t, d1); raise exception 'FALLO: duplicado';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform public.org_add_registration(p2, t, dx); raise exception 'FALLO: division ajena';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform public.org_add_organizer(p2); raise exception 'FALLO: no admin agrego organizador';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- jugador: no cambia division, si cambia status
  perform set_config('request.jwt.claims', json_build_object('sub', p1)::text, true);
  begin update public.tournament_registrations set division_id = d2 where id = reg; raise exception 'FALLO: jugador cambio division';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  update public.tournament_registrations set status = 'retired' where id = reg;

  perform set_config('request.jwt.claims', json_build_object('sub', org_id)::text, true);
  perform public.org_set_registration_status(reg, 'active');
  insert into public.matches(tournament_id, division_id, home_player_id, away_player_id, status, created_by, date)
  values (t, d1, p1, p2, 'scheduled', org_id, now()) returning id into m;

  -- lista esperada vieja
  begin perform public.org_move_registration(reg, t, d2, '{}'); raise exception 'FALLO: lista vieja aceptada';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  -- jugado bloquea mover y quitar
  update public.matches set status = 'played' where id = m;
  if (public.org_preview_registration(reg) ->> 'blocking')::int <> 1 then raise exception 'FALLO: preview blocking'; end if;
  begin perform public.org_move_registration(reg, t, d2, array[m]); raise exception 'FALLO: movio con jugado';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform public.org_remove_registration(reg, array[m]); raise exception 'FALLO: quito con jugado';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  -- pendiente: mover borra el partido y lo guarda
  update public.matches set status = 'scheduled' where id = m;
  perform public.org_move_registration(reg, t2, dx, array[m]);
  if exists (select 1 from public.matches where id = m) then raise exception 'FALLO: partido no quitado'; end if;
  select jsonb_array_length(before -> 'matches') into n from public.admin_audit_log where action = 'move_registration' order by id desc limit 1;
  if n <> 1 then raise exception 'FALLO: sin registro del partido'; end if;
  perform public.org_remove_registration(reg, '{}');
  if exists (select 1 from public.tournament_registrations where id = reg) then raise exception 'FALLO: no quito'; end if;

  -- admin gestiona organizadores
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id)::text, true);
  perform public.org_add_organizer(p2);
  perform public.org_remove_organizer(p2);

  if has_function_privilege('anon', 'public.is_organizer()', 'execute')
     or has_function_privilege('authenticated', 'public._org_log(text,jsonb,jsonb)', 'execute') then
    raise exception 'FALLO: permisos de ejecucion';
  end if;
  raise exception 'PRUEBAS_OK';
end $$;
