-- ============================================================
-- NutriPro — pacientes e consultas isolados por nutricionista
-- Execute no Supabase: SQL Editor > New query > Run
-- ============================================================

create table if not exists public.nutripro_patients (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  nome       text not null default '',
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.nutripro_consultas (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  patient_id text not null,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, patient_id) references public.nutripro_patients(user_id, id) on delete cascade
);

create index if not exists nutripro_consultas_patient_idx on public.nutripro_consultas (user_id, patient_id);

create or replace function public.nutripro_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists trg_nutripro_patients_touch on public.nutripro_patients;
create trigger trg_nutripro_patients_touch before update on public.nutripro_patients for each row execute function public.nutripro_touch();
drop trigger if exists trg_nutripro_consultas_touch on public.nutripro_consultas;
create trigger trg_nutripro_consultas_touch before update on public.nutripro_consultas for each row execute function public.nutripro_touch();

-- RLS: cada nutricionista só enxerga e altera as próprias linhas
alter table public.nutripro_patients  enable row level security;
alter table public.nutripro_consultas enable row level security;

drop policy if exists "patients_own"  on public.nutripro_patients;
drop policy if exists "consultas_own" on public.nutripro_consultas;

create policy "patients_own" on public.nutripro_patients
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "consultas_own" on public.nutripro_consultas
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Sem acesso para usuários anônimos
revoke all on public.nutripro_patients, public.nutripro_consultas from anon;
grant select, insert, update, delete on public.nutripro_patients, public.nutripro_consultas to authenticated;
