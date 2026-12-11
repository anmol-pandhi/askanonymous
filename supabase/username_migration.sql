alter table public.question_boxes
  add column if not exists username text not null default ''
  check (username = '' or username ~ '^[A-Za-z0-9_.-]{2,24}$');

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

revoke all on function public.get_public_question_box(text) from public;
grant execute on function public.get_public_question_box(text) to anon, authenticated;