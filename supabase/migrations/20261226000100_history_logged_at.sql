-- Keep unknown times null for existing workouts. Edits preserve the original log time.
alter table public.history add column if not exists logged_at timestamptz;
alter table public.history alter column logged_at set default now();
