alter table public.question_boxes
  add column if not exists theme text not null default 'midnight'
  check (theme in ('midnight', 'pine', 'daylight', 'blush', 'tide', 'prism'));

grant select, insert, update on public.question_boxes to authenticated;

drop policy if exists "Owners can update their boxes" on public.question_boxes;
create policy "Owners can update their boxes"
  on public.question_boxes for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop function if exists public.get_public_question_box(text);
create function public.get_public_question_box(p_slug text)
returns table (id uuid, title text, slug text, theme text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select question_boxes.id, question_boxes.title, question_boxes.slug, question_boxes.theme
  from public.question_boxes
  where question_boxes.slug = p_slug
  limit 1;
$$;

revoke all on function public.get_public_question_box(text) from public;
grant execute on function public.get_public_question_box(text) to anon, authenticated;