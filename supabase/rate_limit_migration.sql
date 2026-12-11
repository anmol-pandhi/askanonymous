create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists private.question_rate_limit_key (
  singleton boolean primary key default true check (singleton),
  secret bytea not null
);

insert into private.question_rate_limit_key (singleton, secret)
values (true, extensions.gen_random_bytes(32))
on conflict (singleton) do nothing;

create table if not exists private.question_submission_rate_limits (
  client_hash text not null,
  submitted_at timestamptz not null default now()
);

create index if not exists question_submission_rate_limits_client_time_idx
  on private.question_submission_rate_limits (client_hash, submitted_at);
create index if not exists question_submission_rate_limits_time_idx
  on private.question_submission_rate_limits (submitted_at);

alter table private.question_rate_limit_key enable row level security;
alter table private.question_submission_rate_limits enable row level security;
revoke all on table private.question_rate_limit_key, private.question_submission_rate_limits
  from public, anon, authenticated, service_role;

create or replace function private.enforce_question_submission_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_method text := current_setting('request.method', true);
  request_path text := ltrim(coalesce(current_setting('request.path', true), ''), '/');
  request_headers jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  client_ip inet;
  v_client_hash text;
  secret_key bytea;
  recent_submissions integer;
begin
  if request_method is distinct from 'POST'
    or right(request_path, length('rpc/submit_anonymous_question')) <> 'rpc/submit_anonymous_question' then
    return new;
  end if;

  client_ip := nullif(btrim(split_part(coalesce(
    nullif(request_headers ->> 'x-forwarded-for', ''),
    nullif(request_headers ->> 'x-real-ip', ''),
    nullif(request_headers ->> 'cf-connecting-ip', ''),
    ''
  ), ',', 1)), '')::inet;

  if client_ip is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('message', 'Unable to verify request source. Please retry.')::text,
      detail = json_build_object('status', 503, 'status_text', 'Service Unavailable')::text;
  end if;

  select secret into secret_key
  from private.question_rate_limit_key
  where singleton;

  if secret_key is null then
    raise exception 'Submission rate limiter is unavailable';
  end if;

  v_client_hash := encode(extensions.hmac(convert_to(client_ip::text, 'UTF8'), secret_key, 'sha256'), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(v_client_hash, 0));

  delete from private.question_submission_rate_limits
  where submitted_at < now() - interval '5 minutes';

  select count(*) into recent_submissions
  from private.question_submission_rate_limits
  where client_hash = v_client_hash
    and submitted_at >= now() - interval '5 minutes';

  if recent_submissions >= 10 then
    raise sqlstate 'PGRST' using
      message = json_build_object('message', 'Too many questions. Please try again in five minutes.')::text,
      detail = json_build_object('status', 429, 'status_text', 'Too Many Requests')::text;
  end if;

  insert into private.question_submission_rate_limits (client_hash)
  values (v_client_hash);

  return new;
end;
$$;

revoke all on function private.enforce_question_submission_rate_limit() from public, anon, authenticated, service_role;
grant usage on schema private to anon, authenticated;
grant execute on function private.enforce_question_submission_rate_limit() to anon, authenticated;

drop trigger if exists enforce_question_submission_rate_limit on public.questions;
create trigger enforce_question_submission_rate_limit
  before insert on public.questions
  for each row execute function private.enforce_question_submission_rate_limit();