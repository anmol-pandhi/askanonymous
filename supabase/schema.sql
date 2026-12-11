create table public.question_boxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  slug text not null unique,
  theme text not null default 'midnight' check (theme in ('midnight', 'pine', 'daylight', 'blush', 'tide', 'prism')),
  username text not null default '' check (username = '' or username ~ '^[A-Za-z0-9_.-]{2,24}$'),
  created_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.question_boxes (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  logo_path text,
  updated_at timestamptz not null default now()
);

alter table public.question_boxes enable row level security;
alter table public.questions enable row level security;
alter table public.profiles enable row level security;

grant usage on schema public to anon, authenticated;
revoke all privileges on table public.question_boxes, public.questions, public.profiles from anon, public;
grant select, insert, update, delete on public.question_boxes to authenticated;
grant select on public.questions to authenticated;
grant select, insert, update on public.profiles to authenticated;

create policy "Owners can read their boxes"
  on public.question_boxes for select to authenticated
  using (auth.uid() = user_id);

create policy "Owners can create their boxes"
  on public.question_boxes for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owners can update their boxes"
  on public.question_boxes for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Owners can delete their boxes"
  on public.question_boxes for delete to authenticated
  using (auth.uid() = user_id);

create policy "Owners can read questions in their boxes"
  on public.questions for select to authenticated
  using (
    exists (
      select 1 from public.question_boxes
      where question_boxes.id = questions.box_id
        and question_boxes.user_id = auth.uid()
    )
  );

create policy "Owners can read their profile"
  on public.profiles for select to authenticated
  using (auth.uid() = user_id);

create policy "Owners can create their profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Owners can update their profile"
  on public.profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-logos', 'brand-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

create policy "Public can view brand logos"
  on storage.objects for select to public
  using (bucket_id = 'brand-logos');

create policy "Owners can upload their brand logos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Owners can update their brand logos"
  on storage.objects for update to authenticated
  using (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Owners can delete their brand logos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text);

drop function if exists public.get_public_question_box(text);

create function public.get_public_question_box(p_slug text)
returns table (id uuid, title text, slug text, theme text, username text, logo_path text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select question_boxes.id, question_boxes.title, question_boxes.slug, question_boxes.theme, question_boxes.username, profiles.logo_path
  from public.question_boxes
  left join public.profiles on profiles.user_id = question_boxes.user_id
  where question_boxes.slug = p_slug
  limit 1;
$$;

create or replace function public.submit_anonymous_question(p_slug text, p_body text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_box_id uuid;
begin
  if p_body is null or char_length(btrim(p_body)) not between 1 and 1000 then
    raise exception 'Question must be between 1 and 1000 characters';
  end if;

  select question_boxes.id into target_box_id
  from public.question_boxes
  where question_boxes.slug = p_slug;

  if target_box_id is null then
    raise exception 'Question box not found';
  end if;

  insert into public.questions (box_id, body)
  values (target_box_id, btrim(p_body));
end;
$$;

revoke all on function public.get_public_question_box(text) from public;
revoke all on function public.submit_anonymous_question(text, text) from public;
grant execute on function public.get_public_question_box(text) to anon, authenticated;
grant execute on function public.submit_anonymous_question(text, text) to anon, authenticated;

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table private.question_rate_limit_key (
  singleton boolean primary key default true check (singleton),
  secret bytea not null
);

insert into private.question_rate_limit_key (singleton, secret)
values (true, extensions.gen_random_bytes(32))
on conflict (singleton) do nothing;

create table private.question_submission_rate_limits (
  client_hash text not null,
  submitted_at timestamptz not null default now()
);

create index question_submission_rate_limits_client_time_idx
  on private.question_submission_rate_limits (client_hash, submitted_at);
create index question_submission_rate_limits_time_idx
  on private.question_submission_rate_limits (submitted_at);

alter table private.question_rate_limit_key enable row level security;
alter table private.question_submission_rate_limits enable row level security;
revoke all on table private.question_rate_limit_key, private.question_submission_rate_limits
  from public, anon, authenticated, service_role;

create function private.enforce_question_submission_rate_limit()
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

create trigger enforce_question_submission_rate_limit
  before insert on public.questions
  for each row execute function private.enforce_question_submission_rate_limit();