-- ════════════════════════════════════════════════════════════════
--  맛있는 붕어빵 온라인 랭킹 스키마 (Supabase)
--  사용법: Supabase 대시보드 → SQL Editor → 이 파일 전체 붙여넣기 → Run
--  여러 번 실행해도 안전합니다(idempotent).
--
--  ✅ 와르르 캐치·뻥! 승부차기·딱! 홈런·꼼짝! 무궁화·푸덕! 등과 같은 Supabase 프로젝트에 그대로 실행하면 됩니다.
--     맛있는 붕어빵 기록은 따로 저장(private.bg_*)되고, 다른 게임 기록은 건드리지 않습니다.
--     공용 부품(금지어·IP 해시·팀 이름 검사·기간 계산)은 다른 게임과 글자까지 같은 내용이라 같이 써요.
--
--  랭킹: 하루 장사 한 판 = 기록 1개 (가게 이름 단위)
--   · 번 동전이 많을수록 위 (같으면 공동 순위)
--   · 손님마다 '동전.별' 목록을 받아 서버가 다시 더해서 비교 (js/config.js 와 같은 규칙)
--   · 나누는 기준: 난이도(일반/아기) × 기간(오늘/이번 주/이번 달, 한국시간)
--
--  보안 설계 (다른 게임과 같음)
--   · 테이블은 모두 private 스키마 → REST API 로 직접 읽기/쓰기 불가, RLS + 권한 회수
--   · 브라우저는 함수 3개만 호출: bg_start_session / bg_submit_score / bg_get_leaderboard
--   · 점수는 서버가 발급한 1회용 세션으로만 등록, 서버 시계로 경기 시간 검증
--   · 팀 이름 규칙·욕설 필터, IP 기준 요청 제한. IP 는 '날짜별 솔트 해시'로만, 2일만 보관
-- ════════════════════════════════════════════════════════════════

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on schema private from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on schema private from authenticated'; end if;
end $$;

-- ── 비밀 솔트 (IP 해시용, 외부 노출 없음) ──
create table if not exists private.app_secret (
  id   int primary key default 1 check (id = 1),
  salt text not null
);
insert into private.app_secret (id, salt)
values (1, encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (id) do nothing;

-- ── 금지어 (팀 이름) — 소문자·공백/기호 제거 후 부분일치로 검사 ──
create table if not exists private.banned_words (word text primary key);
insert into private.banned_words (word) values
  ('시발'),('씨발'),('씨빨'),('시빨'),('씨바'),('ㅅㅂ'),('ㅆㅂ'),('ㅅ1ㅂ'),('병신'),('븅신'),('빙신'),('ㅂㅅ'),('개새'),('개색'),('개세'),('새끼'),('섀끼'),('ㅅㄲ'),
  ('좆'),('존나'),('졸라'),('ㅈㄴ'),('지랄'),('ㅈㄹ'),('미친'),('ㅁㅊ'),('엠창'),('니애미'),('느금'),('염병'),('썅'),('쌍년'),('창녀'),('걸레'),('보지'),('자지'),('섹스'),('야동'),
  ('일베'),('메갈'),('한남'),('김치녀'),('틀딱'),('장애인새'),('찐따'),('애미'),('애비'),
  ('fuck'),('shit'),('bitch'),('sex'),('porn'),('dick'),('pussy'),('nigger'),('nigga'),('slut'),('whore'),
  ('admin'),('관리자'),('운영자'),('운영진')
on conflict do nothing;

-- ── 경기 세션 (1팀 × 하루 장사 1판 = 1세션, 1회만 등록) ──
create table if not exists private.bg_sessions (
  id           uuid primary key default gen_random_uuid(),
  mode         text not null check (mode in ('normal', 'kid')),
  team_name    text not null,
  ip_hash      text not null,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists bg_sessions_ip_time_idx on private.bg_sessions (ip_hash, started_at desc);
create index if not exists bg_sessions_time_idx on private.bg_sessions (started_at);

-- ── 기록 ──
--  cust_log: 손님마다 '동전.별' (예: '6.3,8.3,0.0,12.2,…')
create table if not exists private.bg_scores (
  id           bigint generated always as identity primary key,
  mode         text not null check (mode in ('normal', 'kid')),
  team_name    text not null check (char_length(team_name) between 2 and 12),
  score        int  not null check (score between 0 and 400),
  stars        int  not null check (stars between 0 and 30),
  served       int  not null check (served between 0 and 10),
  cust_log     text not null,
  created_at   timestamptz not null default now(),
  hidden       boolean not null default false     -- 관리자가 부적절한 기록을 숨길 때
);
create index if not exists bg_scores_rank_idx on private.bg_scores (mode, created_at desc, score desc);

alter table private.app_secret   enable row level security;
alter table private.banned_words enable row level security;
alter table private.bg_sessions  enable row level security;
alter table private.bg_scores    enable row level security;
revoke all on all tables in schema private from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on all tables in schema private from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on all tables in schema private from authenticated'; end if;
end $$;


-- ════════════════ 공용 내부 함수 (와르르 캐치와 같은 내용) ════════════════

-- 막대그래프 구간 폭 (js/util.js niceStep 과 같은 규칙)
create or replace function private.nice_step(raw numeric)
returns int language plpgsql immutable set search_path = '' as $$
declare p numeric; f numeric; m numeric;
begin
  if raw is null or raw <= 1 then return 1; end if;
  p := power(10::numeric, floor(log(10::numeric, raw)));
  f := raw / p;
  m := case when f <= 1 then 1 when f <= 2 then 2 when f <= 2.5 then 2.5 when f <= 5 then 5 else 10 end;
  return ceil(m * p)::int;
end $$;

-- 요청 IP → 날짜별 솔트 해시 (원본 IP 는 저장하지 않음)
create or replace function private.client_ip_hash()
returns text language plpgsql stable security definer set search_path = '' as $$
declare h json; ip text; s text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then h := null;
  end;
  ip := coalesce(
    nullif(h ->> 'cf-connecting-ip', ''),
    nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''),
    nullif(h ->> 'x-real-ip', ''),
    'unknown');
  select a.salt into s from private.app_secret a where a.id = 1;
  return encode(extensions.digest(ip || '|' || to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD') || '|' || s, 'sha256'), 'hex');
end $$;

-- 팀 이름 검사 (js/nickname.js 와 같은 규칙). 통과하면 정규화된 이름을 돌려줌
create or replace function private.check_team(p text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare n text; k text;
begin
  n := btrim(regexp_replace(normalize(coalesce(p, ''), NFC), '\s+', ' ', 'g'));
  if char_length(n) < 2 or char_length(n) > 12 then raise exception 'bad_name_length' using errcode = '22023'; end if;
  if n !~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 _♥★-]+$' then raise exception 'bad_name_chars' using errcode = '22023'; end if;
  k := lower(regexp_replace(n, '[^가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9]', '', 'g'));
  if k ~ '[0-9]{7,}' then raise exception 'bad_name_digits' using errcode = '22023'; end if;
  if exists (select 1 from private.banned_words w where position(w.word in k) > 0) then
    raise exception 'banned_name' using errcode = '22023';
  end if;
  return n;
end $$;

-- 한국시간 기준 기간 시작 (주간은 월요일 시작)
create or replace function private.period_from(p_period text)
returns timestamptz language plpgsql stable set search_path = '' as $$
begin
  if p_period not in ('day', 'week', 'month') then raise exception 'bad_period' using errcode = '22023'; end if;
  return date_trunc(p_period, now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
end $$;

-- ════════════════ 맛있는 붕어빵 공개 함수 (브라우저가 호출) ════════════════

-- 1) 하루 장사 시작: 팀마다 1회용 세션 발급
create or replace function public.bg_start_session(p_mode text, p_team text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_hash text; v_team text; v_id uuid; v_cnt int;
begin
  if p_mode is null or p_mode not in ('normal', 'kid') then raise exception 'bad_mode' using errcode = '22023'; end if;
  v_team := private.check_team(p_team);
  v_hash := private.client_ip_hash();

  select count(*) into v_cnt from private.bg_sessions
   where ip_hash = v_hash and started_at > now() - interval '1 minute';
  if v_cnt >= 12 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select count(*) into v_cnt from private.bg_sessions
   where ip_hash = v_hash and started_at > now() - interval '1 hour';
  if v_cnt >= 240 then raise exception 'rate_limited' using errcode = 'P0001'; end if;

  insert into private.bg_sessions (mode, team_name, ip_hash)
  values (p_mode, v_team, v_hash)
  returning id into v_id;

  if random() < 0.05 then
    delete from private.bg_sessions where started_at < now() - interval '2 days';
  end if;
  return v_id;
end $$;

-- 2) 기록 등록: 세션당 1회. 손님마다 '동전.별' 목록으로 서버가 다시 더함 (js/config.js 와 같은 규칙)
--    · 손님 수: 일반 8명 · 아기 6명 (STAGES 의 customers / kidCustomers 합)
--    · 손님 한 명: 별 0~3개. 별 0개 = 그냥 간 손님(동전 0). 동전은 빵값 + 별 보너스로 최대 30
--    · 경기 시간: 하루 최소 일반 60초 · 아기 45초 (굽는 시간만 해도 이보다 김)
create or replace function public.bg_submit_score(p_session uuid, p_score int, p_log text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  s record; v_elapsed_ms bigint; v_sum int := 0; v_stars int := 0; v_served int := 0; v_n int := 0; v_need int;
  part text; f text[]; c int; st int;
  v_from timestamptz; v_rank int; v_count int;
begin
  -- 세션 소모 (실패해도 다시 쓸 수 없음 → 숫자 바꿔가며 재시도 불가)
  update private.bg_sessions
     set submitted_at = now()
   where id = p_session and submitted_at is null and started_at > now() - interval '24 hours'
  returning mode, team_name, started_at into s;
  if not found then return json_build_object('ok', false, 'reason', 'invalid_session'); end if;

  if p_score is null or p_log is null
     or char_length(p_log) > 60 or p_log !~ '^[0-9]{1,2}\.[0-3](,[0-9]{1,2}\.[0-3]){0,9}$' then
    return json_build_object('ok', false, 'reason', 'implausible');
  end if;

  v_need := case when s.mode = 'kid' then 6 else 8 end;
  foreach part in array string_to_array(p_log, ',') loop
    f := string_to_array(part, '.');
    c := f[1]::int; st := f[2]::int;
    if c > 30 or (st = 0 and c <> 0) or (st > 0 and c < st) then return json_build_object('ok', false, 'reason', 'implausible'); end if;
    v_sum := v_sum + c; v_stars := v_stars + st; v_n := v_n + 1;
    if st > 0 then v_served := v_served + 1; end if;
  end loop;

  v_elapsed_ms := floor(extract(epoch from (now() - s.started_at)) * 1000)::bigint;
  if v_n <> v_need or p_score <> v_sum or v_elapsed_ms < (case when s.mode = 'kid' then 45000 else 60000 end) then
    return json_build_object('ok', false, 'reason', 'implausible');
  end if;

  insert into private.bg_scores (mode, team_name, score, stars, served, cust_log)
  values (s.mode, s.team_name, v_sum, v_stars, v_served, p_log);

  v_from := private.period_from('day');
  select count(*) filter (where sc.score > v_sum) + 1, count(*) into v_rank, v_count
    from private.bg_scores sc
   where sc.mode = s.mode and sc.created_at >= v_from and not sc.hidden;

  return json_build_object('ok', true, 'rank', v_rank, 'count', v_count);
end $$;

-- 3) 랭킹: 난이도 × 기간 → TOP10 + 동전 분포 + 내 순위
create or replace function public.bg_get_leaderboard(p_mode text, p_period text, p_score int default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz; v_total int; v_max int; v_step int; v_top json; v_bins json; v_rank int;
begin
  if p_mode is null or p_mode not in ('normal', 'kid') then raise exception 'bad_mode' using errcode = '22023'; end if;
  v_from := private.period_from(p_period);

  select count(*), coalesce(max(sc.score), 0) into v_total, v_max
    from private.bg_scores sc
   where sc.mode = p_mode and sc.created_at >= v_from and not sc.hidden;
  v_step := private.nice_step(v_max / 10.0);

  -- 순위 = 나보다 많이 번 기록 수 + 1 (같으면 공동 순위). 같은 순위끼리는 먼저 한 기록이 위
  select coalesce(json_agg(x order by x.rank, x.at), '[]'::json) into v_top from (
    select rank() over (order by t.score desc) as rank, t.team, t.score, t.stars, t.at
      from (select sc.team_name as team, sc.score, sc.stars, sc.created_at as at
              from private.bg_scores sc
             where sc.mode = p_mode and sc.created_at >= v_from and not sc.hidden) t
     order by t.score desc, t.at asc limit 10) x;

  select coalesce(json_agg(json_build_object('b', x.b, 'c', x.c) order by x.b), '[]'::json) into v_bins from (
    select sc.score / v_step as b, count(*) as c
      from private.bg_scores sc
     where sc.mode = p_mode and sc.created_at >= v_from and not sc.hidden
     group by 1) x;

  if p_score is not null then
    select count(*) + 1 into v_rank from private.bg_scores sc
     where sc.mode = p_mode and sc.created_at >= v_from and not sc.hidden
       and sc.score > p_score;
  end if;

  return json_build_object('total', v_total, 'max', v_max, 'step', v_step, 'top', v_top, 'bins', v_bins, 'my_rank', v_rank);
end $$;

-- ── 실행 권한: 공개 함수 3개만 ──
revoke all on function public.bg_start_session(text, text) from public;
revoke all on function public.bg_submit_score(uuid, int, text) from public;
revoke all on function public.bg_get_leaderboard(text, text, int) from public;
revoke all on all functions in schema private from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.bg_start_session(text, text) to anon';
    execute 'grant execute on function public.bg_submit_score(uuid, int, text) to anon';
    execute 'grant execute on function public.bg_get_leaderboard(text, text, int) to anon';
    execute 'revoke all on all functions in schema private from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.bg_start_session(text, text) to authenticated';
    execute 'grant execute on function public.bg_submit_score(uuid, int, text) to authenticated';
    execute 'grant execute on function public.bg_get_leaderboard(text, text, int) to authenticated';
    execute 'revoke all on all functions in schema private from authenticated';
  end if;
end $$;

-- ════════════════ 오래된 세션 자동 삭제 (예약 작업) ════════════════
--  화면 안내 '도배 방지용 IP는 2일만 보관'을 지키는 장치. 매시간 2일 지난 세션(IP 해시 포함)을 지웁니다.
--  pg_cron 을 켤 수 없으면 알림만 남기고 넘어갑니다(나머지 설치에는 영향 없음).
--  확인:  select jobname, schedule, active from cron.job;
do $$ begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron 을 켜지 못했어요: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('bungeo-session-cleanup', '53 * * * *',
      $job$delete from private.bg_sessions where started_at < now() - interval '2 days'$job$);
  else
    raise notice '세션 자동 삭제를 등록하지 못했어요 — Database → Extensions 에서 pg_cron 을 켠 뒤 이 파일을 다시 실행하세요';
  end if;
end $$;

-- ════════════════ 관리자용 (SQL Editor 에서 직접 실행) ════════════════
-- 최근 기록 보기:
--   select id, mode, team_name, score, stars, served, cust_log, created_at from private.bg_scores order by created_at desc limit 50;
-- 부적절한 이름 숨기기:
--   update private.bg_scores set hidden = true where team_name = '문제되는이름';
-- 금지어 추가 (모든 게임에 같이 적용):
--   insert into private.banned_words(word) values ('추가할단어') on conflict do nothing;
-- 13개월 지난 기록 정리:
--   delete from private.bg_scores where created_at < now() - interval '13 months';
