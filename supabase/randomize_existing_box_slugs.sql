update public.question_boxes
set slug = replace(gen_random_uuid()::text, '-', '')
where slug ~ '^[A-Za-z0-9]{1,12}-[a-z0-9]{6}$';