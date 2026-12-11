create table public.question_boxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  slug text not null unique,
  theme text not null default 'midnight' check (theme in ('midnight', 'pine', 'daylight', 'blush')),
  username text not null default '' check (username = '' or username ~ '^[A-Za-z0-9_.-]{2,24}$'),
  created_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.question_boxes (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.question_boxes enable row level security;
alter table public.questions enable row level security;

grant usage on schema public to anon, authenticated;
revoke all privileges on table public.question_boxes, public.questions from anon, public;
grant select, insert, update on public.question_boxes to authenticated;
grant select on public.questions to authenticated;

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

create policy "Owners can read questions in their boxes"
  on public.questions for select to authenticated
  using (
    exists (
      select 1 from public.question_boxes
      where question_boxes.id = questions.box_id
        and question_boxes.user_id = auth.uid()
    )
  );

drop function if exists public.get_public_question_box(text);

create function public.get_public_question_box(p_slug text)
returns table (id uuid, title text, slug text, theme text, username text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select question_boxes.id, question_boxes.title, question_boxes.slug, question_boxes.theme, question_boxes.username
  from public.question_boxes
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