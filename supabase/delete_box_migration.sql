grant delete on public.question_boxes to authenticated;

drop policy if exists "Owners can delete their boxes" on public.question_boxes;
create policy "Owners can delete their boxes"
  on public.question_boxes for delete to authenticated
  using (auth.uid() = user_id);