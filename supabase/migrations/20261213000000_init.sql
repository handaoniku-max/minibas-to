-- TO当番アプリ 初期スキーマ
-- 方針:
--   * 全テーブルで RLS を有効にし、ポリシーは作らない → anon / authenticated からの直接 SELECT/INSERT/UPDATE/DELETE はすべて拒否
--   * 閲覧は get_all(合言葉) 、更新は各 RPC(更新パスワード) 経由のみ。いずれも SECURITY DEFINER で、先頭でパスワードを検証する
--   * パスワードは pgcrypto の crypt(bcrypt) でハッシュ化して settings に保存

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- テーブル
-- ---------------------------------------------------------------------------

create table if not exists public.settings (
  id                 int primary key default 1 check (id = 1),
  password_hash      text not null,             -- 更新パスワード
  view_password_hash text not null,             -- 閲覧用の合言葉
  ok_min             int  not null default 1,   -- 1試合の組に入れる「その係が○の子」の最小人数
  ok_max             int  not null default 2,
  other_min          int  not null default 2,   -- △・×の子の最小人数
  other_max          int  not null default 3,
  daily_limit        int  not null default 2,   -- 1日の TO 担当上限（試合数）
  mop_count          int  not null default 4,   -- 1試合のモップ人数
  weight_total       int  not null default 10,  -- 優先度の重み: 今季 TO 総回数
  weight_role        int  not null default 1,   -- 優先度の重み: その係の回数
  season_start       date not null default date '2026-04-01'
);

create table if not exists public.members (
  id           uuid primary key default gen_random_uuid(),
  display_name text not null unique,
  grade        int,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists public.roles (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  kind       text not null check (kind in ('to', 'mop')),
  sort_order int  not null default 0,
  active     boolean not null default true
);

create table if not exists public.skills (
  member_id  uuid not null references public.members(id) on delete cascade,
  role_id    uuid not null references public.roles(id) on delete cascade,
  level      text not null check (level in ('x', 'tri', 'ok')),
  updated_at timestamptz not null default now(),
  primary key (member_id, role_id)
);

create table if not exists public.game_days (
  id    uuid primary key default gen_random_uuid(),
  date  date not null,
  venue text not null default ''
);

create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  game_day_id uuid not null references public.game_days(id) on delete cascade,
  game_no     int  not null default 1,
  matchup     text not null default '',
  has_to      boolean not null default true,
  has_mop     boolean not null default true
);

-- 行が無い = 参加（既定 true）
create table if not exists public.attendances (
  game_day_id uuid not null references public.game_days(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  attending   boolean not null default true,
  primary key (game_day_id, member_id)
);

-- 1行 = 1枠。TO は係ごとに slot=0 の1枠、モップは slot=0..mop_count-1。
-- 付き添い（その係が○の子 or 大人の名前）は担当行に持たせる。
create table if not exists public.assignments (
  id                    uuid primary key default gen_random_uuid(),
  game_id               uuid not null references public.games(id) on delete cascade,
  role_id               uuid not null references public.roles(id) on delete cascade,
  slot                  int  not null default 0,
  member_id             uuid references public.members(id) on delete set null,
  supporter_member_id   uuid references public.members(id) on delete set null,
  supporter_name        text,
  confirmed             boolean not null default false,
  changed_after_confirm boolean not null default false,
  unique (game_id, role_id, slot)
);

create table if not exists public.records (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references public.games(id) on delete cascade,
  role_id     uuid not null references public.roles(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  position    text not null check (position in ('main', 'support')),
  status      text not null check (status in ('done', 'not_done')),
  memo        text,
  recorded_at timestamptz not null default now()
);

create index if not exists games_day_idx       on public.games(game_day_id);
create index if not exists assignments_game_idx on public.assignments(game_id);
create index if not exists records_game_idx     on public.records(game_id);
create index if not exists records_member_idx   on public.records(member_id);

-- ---------------------------------------------------------------------------
-- RLS: 有効化のみ（ポリシー無し = 全拒否）
-- ---------------------------------------------------------------------------
alter table public.settings    enable row level security;
alter table public.members     enable row level security;
alter table public.roles       enable row level security;
alter table public.skills      enable row level security;
alter table public.game_days   enable row level security;
alter table public.games       enable row level security;
alter table public.attendances enable row level security;
alter table public.assignments enable row level security;
alter table public.records     enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 初期データ（係）
-- ---------------------------------------------------------------------------
insert into public.roles (name, kind, sort_order) values
  ('スコア・アロー', 'to', 1),
  ('タイマー',       'to', 2),
  ('旗',             'to', 3),
  ('24秒',           'to', 4),
  ('モップ',         'mop', 5)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- パスワード検証（内部用）
-- ---------------------------------------------------------------------------
create or replace function public._check_update(p_password text)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  if p_password is null or not exists (
    select 1 from settings where id = 1 and password_hash = crypt(p_password, password_hash)
  ) then
    raise exception 'invalid_password' using errcode = '28P01';
  end if;
end $$;

create or replace function public._check_view(p_password text)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  if p_password is null or not exists (
    select 1 from settings where id = 1 and (
      view_password_hash = crypt(p_password, view_password_hash)
      or password_hash = crypt(p_password, password_hash)
    )
  ) then
    raise exception 'invalid_password' using errcode = '28P01';
  end if;
end $$;

revoke execute on function public._check_update(text) from public, anon, authenticated;
revoke execute on function public._check_view(text)   from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 公開 RPC
-- ---------------------------------------------------------------------------

create or replace function public.check_view_password(p_password text)
returns boolean language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_view(p_password);
  return true;
exception when sqlstate '28P01' then
  return false;
end $$;

create or replace function public.check_update_password(p_password text)
returns boolean language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  return true;
exception when sqlstate '28P01' then
  return false;
end $$;

-- 閲覧: 全データを JSON で返す（チーム1つ分なので小さい）
create or replace function public.get_all(p_password text)
returns jsonb language plpgsql security definer stable
set search_path = public, extensions as $$
begin
  perform _check_view(p_password);
  return jsonb_build_object(
    'members',     coalesce((select jsonb_agg(to_jsonb(m) order by m.display_name) from members m), '[]'::jsonb),
    'roles',       coalesce((select jsonb_agg(to_jsonb(r) order by r.sort_order, r.name) from roles r), '[]'::jsonb),
    'skills',      coalesce((select jsonb_agg(to_jsonb(s)) from skills s), '[]'::jsonb),
    'game_days',   coalesce((select jsonb_agg(to_jsonb(d) order by d.date) from game_days d), '[]'::jsonb),
    'games',       coalesce((select jsonb_agg(to_jsonb(g) order by g.game_no) from games g), '[]'::jsonb),
    'attendances', coalesce((select jsonb_agg(to_jsonb(a)) from attendances a), '[]'::jsonb),
    'assignments', coalesce((select jsonb_agg(to_jsonb(a)) from assignments a), '[]'::jsonb),
    'records',     coalesce((select jsonb_agg(to_jsonb(r) order by r.recorded_at) from records r), '[]'::jsonb),
    'settings',    (select to_jsonb(s) - 'password_hash' - 'view_password_hash' - 'id' from settings s where id = 1)
  );
end $$;

-- メンバー
create or replace function public.upsert_member(
  p_password text, p_id uuid, p_display_name text, p_grade int, p_active boolean
) returns uuid language plpgsql security definer
set search_path = public, extensions as $$
declare v_id uuid;
begin
  perform _check_update(p_password);
  if coalesce(trim(p_display_name), '') = '' then
    raise exception '表示名を入力してください';
  end if;
  if p_id is null then
    insert into members (display_name, grade, active)
    values (trim(p_display_name), p_grade, coalesce(p_active, true))
    returning id into v_id;
  else
    update members set display_name = trim(p_display_name), grade = p_grade, active = coalesce(p_active, true)
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- スキル（p_level が null なら削除 = 未登録）
create or replace function public.set_skill(
  p_password text, p_member_id uuid, p_role_id uuid, p_level text
) returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  if p_level is null then
    delete from skills where member_id = p_member_id and role_id = p_role_id;
  else
    insert into skills (member_id, role_id, level, updated_at)
    values (p_member_id, p_role_id, p_level, now())
    on conflict (member_id, role_id) do update set level = excluded.level, updated_at = now();
  end if;
end $$;

-- アンケート取り込み: [{display_name, grade?, skills: [{role_id, level}]}]
create or replace function public.import_survey(p_password text, p_entries jsonb)
returns int language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_e jsonb; v_s jsonb; v_id uuid; v_name text; v_grade int; v_count int := 0;
begin
  perform _check_update(p_password);
  for v_e in select * from jsonb_array_elements(p_entries) loop
    v_name := trim(v_e->>'display_name');
    if coalesce(v_name, '') = '' then continue; end if;
    v_grade := nullif(v_e->>'grade', '')::int;
    select id into v_id from members where display_name = v_name;
    if v_id is null then
      insert into members (display_name, grade) values (v_name, v_grade) returning id into v_id;
    elsif v_grade is not null then
      update members set grade = v_grade where id = v_id;
    end if;
    for v_s in select * from jsonb_array_elements(coalesce(v_e->'skills', '[]'::jsonb)) loop
      insert into skills (member_id, role_id, level, updated_at)
      values (v_id, (v_s->>'role_id')::uuid, v_s->>'level', now())
      on conflict (member_id, role_id) do update set level = excluded.level, updated_at = now();
    end loop;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 係
create or replace function public.upsert_role(
  p_password text, p_id uuid, p_name text, p_kind text, p_active boolean
) returns uuid language plpgsql security definer
set search_path = public, extensions as $$
declare v_id uuid;
begin
  perform _check_update(p_password);
  if coalesce(trim(p_name), '') = '' then
    raise exception '係名を入力してください';
  end if;
  if p_id is null then
    insert into roles (name, kind, sort_order, active)
    values (trim(p_name), p_kind, coalesce((select max(sort_order) from roles), 0) + 1, coalesce(p_active, true))
    returning id into v_id;
  else
    update roles set name = trim(p_name), kind = p_kind, active = coalesce(p_active, true) where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

create or replace function public.reorder_roles(p_password text, p_ids uuid[])
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  update roles r set sort_order = x.ord
  from unnest(p_ids) with ordinality as x(id, ord)
  where r.id = x.id;
end $$;

-- 担当・実績で使われていれば無効化、そうでなければ削除
create or replace function public.delete_role(p_password text, p_id uuid)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  if exists (select 1 from records where role_id = p_id)
     or exists (select 1 from assignments where role_id = p_id) then
    update roles set active = false where id = p_id;
  else
    delete from roles where id = p_id;
  end if;
end $$;

-- 試合日・試合
create or replace function public.upsert_game_day(p_password text, p_id uuid, p_date date, p_venue text)
returns uuid language plpgsql security definer
set search_path = public, extensions as $$
declare v_id uuid;
begin
  perform _check_update(p_password);
  if p_id is null then
    insert into game_days (date, venue) values (p_date, coalesce(p_venue, '')) returning id into v_id;
  else
    update game_days set date = p_date, venue = coalesce(p_venue, '') where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

create or replace function public.delete_game_day(p_password text, p_id uuid)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  delete from game_days where id = p_id;
end $$;

create or replace function public.upsert_game(
  p_password text, p_id uuid, p_game_day_id uuid, p_game_no int, p_matchup text,
  p_has_to boolean, p_has_mop boolean
) returns uuid language plpgsql security definer
set search_path = public, extensions as $$
declare v_id uuid;
begin
  perform _check_update(p_password);
  if p_id is null then
    insert into games (game_day_id, game_no, matchup, has_to, has_mop)
    values (p_game_day_id, coalesce(p_game_no, 1), coalesce(p_matchup, ''), coalesce(p_has_to, true), coalesce(p_has_mop, true))
    returning id into v_id;
  else
    update games set game_no = coalesce(p_game_no, 1), matchup = coalesce(p_matchup, ''),
      has_to = coalesce(p_has_to, true), has_mop = coalesce(p_has_mop, true)
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

create or replace function public.delete_game(p_password text, p_id uuid)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  delete from games where id = p_id;
end $$;

create or replace function public.set_attendance(
  p_password text, p_game_day_id uuid, p_member_id uuid, p_attending boolean
) returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  insert into attendances (game_day_id, member_id, attending)
  values (p_game_day_id, p_member_id, p_attending)
  on conflict (game_day_id, member_id) do update set attending = excluded.attending;
end $$;

-- シフト: その試合日の全枠を置き換える
create or replace function public.save_day_assignments(p_password text, p_game_day_id uuid, p_rows jsonb)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  delete from assignments where game_id in (select id from games where game_day_id = p_game_day_id);
  insert into assignments (game_id, role_id, slot, member_id, supporter_member_id, supporter_name, confirmed, changed_after_confirm)
  select x.game_id, x.role_id, coalesce(x.slot, 0), x.member_id, x.supporter_member_id,
         nullif(trim(x.supporter_name), ''), coalesce(x.confirmed, false), coalesce(x.changed_after_confirm, false)
  from jsonb_to_recordset(p_rows) as x(
    game_id uuid, role_id uuid, slot int, member_id uuid, supporter_member_id uuid,
    supporter_name text, confirmed boolean, changed_after_confirm boolean
  )
  where x.game_id in (select id from games where game_day_id = p_game_day_id);
end $$;

-- 実績: [{game_id, rows: [{role_id, member_id, position, status, memo}]}] 試合ごとに置き換え
create or replace function public.save_records(p_password text, p_games jsonb)
returns void language plpgsql security definer
set search_path = public, extensions as $$
declare v_g jsonb; v_game uuid;
begin
  perform _check_update(p_password);
  for v_g in select * from jsonb_array_elements(p_games) loop
    v_game := (v_g->>'game_id')::uuid;
    delete from records where game_id = v_game;
    insert into records (game_id, role_id, member_id, position, status, memo, recorded_at)
    select v_game, x.role_id, x.member_id, x.position, x.status, nullif(trim(x.memo), ''), now()
    from jsonb_to_recordset(coalesce(v_g->'rows', '[]'::jsonb)) as x(
      role_id uuid, member_id uuid, position text, status text, memo text
    )
    where x.member_id is not null;
  end loop;
end $$;

-- 実績を未入力に戻す
create or replace function public.clear_records(p_password text, p_game_id uuid)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  delete from records where game_id = p_game_id;
end $$;

-- 設定
create or replace function public.update_settings(p_password text, p_s jsonb)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  update settings set
    ok_min       = coalesce((p_s->>'ok_min')::int, ok_min),
    ok_max       = coalesce((p_s->>'ok_max')::int, ok_max),
    other_min    = coalesce((p_s->>'other_min')::int, other_min),
    other_max    = coalesce((p_s->>'other_max')::int, other_max),
    daily_limit  = coalesce((p_s->>'daily_limit')::int, daily_limit),
    mop_count    = coalesce((p_s->>'mop_count')::int, mop_count),
    weight_total = coalesce((p_s->>'weight_total')::int, weight_total),
    weight_role  = coalesce((p_s->>'weight_role')::int, weight_role),
    season_start = coalesce((p_s->>'season_start')::date, season_start)
  where id = 1;
end $$;

create or replace function public.change_password(p_current text, p_new text)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_current);
  if length(coalesce(p_new, '')) < 4 then
    raise exception 'パスワードは4文字以上にしてください';
  end if;
  update settings set password_hash = crypt(p_new, gen_salt('bf')) where id = 1;
end $$;

create or replace function public.change_view_password(p_password text, p_new text)
returns void language plpgsql security definer
set search_path = public, extensions as $$
begin
  perform _check_update(p_password);
  if length(coalesce(p_new, '')) < 4 then
    raise exception '合言葉は4文字以上にしてください';
  end if;
  update settings set view_password_hash = crypt(p_new, gen_salt('bf')) where id = 1;
end $$;

-- 公開 RPC の実行権限（PUBLIC への既定付与を外し、anon / authenticated にだけ付ける）
do $$
declare f text;
begin
  foreach f in array array[
    'check_view_password(text)', 'check_update_password(text)', 'get_all(text)',
    'upsert_member(text,uuid,text,int,boolean)', 'set_skill(text,uuid,uuid,text)', 'import_survey(text,jsonb)',
    'upsert_role(text,uuid,text,text,boolean)', 'reorder_roles(text,uuid[])', 'delete_role(text,uuid)',
    'upsert_game_day(text,uuid,date,text)', 'delete_game_day(text,uuid)',
    'upsert_game(text,uuid,uuid,int,text,boolean,boolean)', 'delete_game(text,uuid)',
    'set_attendance(text,uuid,uuid,boolean)', 'save_day_assignments(text,uuid,jsonb)',
    'save_records(text,jsonb)', 'clear_records(text,uuid)', 'update_settings(text,jsonb)',
    'change_password(text,text)', 'change_view_password(text,text)'
  ] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
