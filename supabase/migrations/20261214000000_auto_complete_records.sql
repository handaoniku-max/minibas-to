-- 実績の自動登録: 毎日 21 時（日本時間）に、実績が未入力の試合を「予定どおり完了」として登録する。
--
-- 対象: 試合日が今日以前（今日の分は 21 時を過ぎてから）・当番あり・シフト確定済み・実績が1件もない試合。
-- 登録内容: 確定シフトの担当と付き添い（子ども）を「実施」で記録する。
--   ただし、その日「不参加」になっている子は「未実施」で記録する。大人の付き添いは記録しない（手入力と同じ）。
-- 手で入力した実績は上書きしない（実績がある試合は対象外）。
-- 「未入力に戻す」をした試合も、次の 21 時に再び自動登録される。

create or replace function public.auto_complete_records(p_now timestamptz default now())
returns int language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Tokyo';
  v_today date := v_local::date;
  v_after21 boolean := v_local::time >= time '21:00';
  v_memo constant text := '21時に自動で「予定どおり完了」';
  v_games uuid[];
begin
  select coalesce(array_agg(g.id), '{}') into v_games
  from games g
  join game_days d on d.id = g.game_day_id
  where (g.has_to or g.has_mop)
    and (d.date < v_today or (d.date = v_today and v_after21))
    and exists (select 1 from assignments a where a.game_id = g.id and a.confirmed)
    and not exists (select 1 from records r where r.game_id = g.id);

  if cardinality(v_games) = 0 then
    return 0;
  end if;

  insert into records (game_id, role_id, member_id, position, status, memo, recorded_at)
  select a.game_id, a.role_id, x.member_id, x.position,
         case when coalesce(att.attending, true) then 'done' else 'not_done' end,
         v_memo, p_now
  from assignments a
  join games g on g.id = a.game_id
  cross join lateral (values (a.member_id, 'main'), (a.supporter_member_id, 'support')) as x(member_id, position)
  left join attendances att on att.game_day_id = g.game_day_id and att.member_id = x.member_id
  where a.game_id = any (v_games)
    and x.member_id is not null;

  return cardinality(v_games);
end $$;

-- 定期実行からだけ呼ぶ。アプリ（anon）からは呼べないようにする
revoke execute on function public.auto_complete_records(timestamptz) from public, anon, authenticated;

-- 毎日 12:00 UTC = 21:00 日本時間に実行する（pg_cron）。同じ名前で登録し直すと上書きされる
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('auto-complete-records', '0 12 * * *', $$select public.auto_complete_records()$$);
