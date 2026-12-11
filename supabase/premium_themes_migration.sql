alter table public.question_boxes
  drop constraint if exists question_boxes_theme_check;

alter table public.question_boxes
  add constraint question_boxes_theme_check
  check (theme in ('midnight', 'pine', 'daylight', 'blush', 'tide', 'prism'));