-- StudySchool: tabela para guardar os dados de cada estudante.
-- Execute este script no Supabase: SQL Editor > New query > Run.

create table if not exists public.studyschool_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  content jsonb not null default
    '{"schedules":[],"tasks":[],"goals":[],"notes":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.studyschool_data enable row level security;

-- Cada estudante só pode consultar, inserir e alterar a própria linha.
create policy "Estudante pode ler seus próprios dados"
on public.studyschool_data for select
to authenticated
using (auth.uid() = user_id);

create policy "Estudante pode inserir seus próprios dados"
on public.studyschool_data for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Estudante pode atualizar seus próprios dados"
on public.studyschool_data for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
