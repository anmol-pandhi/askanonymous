create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  logo_path text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all privileges on table public.profiles from anon, public;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "Owners can read their profile" on public.profiles;
create policy "Owners can read their profile"
  on public.profiles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Owners can create their profile" on public.profiles;
create policy "Owners can create their profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Owners can update their profile" on public.profiles;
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

drop policy if exists "Public can view brand logos" on storage.objects;
create policy "Public can view brand logos"
  on storage.objects for select to public
  using (bucket_id = 'brand-logos');

drop policy if exists "Owners can upload their brand logos" on storage.objects;
create policy "Owners can upload their brand logos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Owners can update their brand logos" on storage.objects;
create policy "Owners can update their brand logos"
  on storage.objects for update to authenticated
  using (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'brand-logos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Owners can delete their brand logos" on storage.objects;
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

revoke all on function public.get_public_question_box(text) from public;
grant execute on function public.get_public_question_box(text) to anon, authenticated;