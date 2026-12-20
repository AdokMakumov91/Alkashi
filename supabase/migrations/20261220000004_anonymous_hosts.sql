-- Миграция 4: ведущий без регистрации.
-- Комнату теперь может создать любой, кто открыл сайт и нажал «Я ведущий»
-- (вход анонимный, как у гостей: без почты и пароля).
-- Чужие комнаты по-прежнему закрыты: управлять можно только своей (RLS и проверки в RPC).
-- Защита от злоупотреблений: не больше 30 незакрытых комнат на одного человека.

create or replace function public.create_room(p_target int default 150)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_room     uuid;
  v_try      int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if (select count(*) from public.rooms where host_id = v_uid and status <> 'closed') >= 30 then
    raise exception 'too_many_rooms';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;

    begin
      insert into public.rooms (code, host_id, target_taps)
      values (v_code, v_uid, coalesce(p_target, 150))
      returning id into v_room;
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try > 20 then
        raise;
      end if;
    end;
  end loop;

  return public._room_state(v_room);
end;
$$;
