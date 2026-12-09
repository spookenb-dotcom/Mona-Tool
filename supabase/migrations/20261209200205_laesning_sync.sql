-- MONA: synkronisering mellem enheder. Hvor langt man er i hver seriebog, og ikke-følsomme indstillinger.
create table public.laesning (
  bruger_id uuid not null references auth.users (id) on delete cascade,
  noegle text not null check (char_length(noegle) <= 120),       -- '<serie>:<nr>' eller '<serie>:<nr>:smag'
  serie text not null check (char_length(serie) <= 80),
  nr smallint not null check (nr between 1 and 99),
  smagsproeve boolean not null default false,
  pos jsonb not null default '{}'::jsonb check (jsonb_typeof(pos) = 'object' and pg_column_size(pos) <= 2000),
  opdateret timestamptz not null default now(),
  primary key (bruger_id, noegle)
);
alter table public.laesning enable row level security;
create policy "egen læsning: læs" on public.laesning for select to authenticated using ((select auth.uid()) = bruger_id);
create policy "egen læsning: ny" on public.laesning for insert to authenticated with check ((select auth.uid()) = bruger_id);
create policy "egen læsning: ret" on public.laesning for update to authenticated using ((select auth.uid()) = bruger_id) with check ((select auth.uid()) = bruger_id);
create policy "egen læsning: slet" on public.laesning for delete to authenticated using ((select auth.uid()) = bruger_id);
revoke all on public.laesning from anon;
grant select, insert, update, delete on public.laesning to authenticated;

-- Indstillinger (læserens tekst/farver, sprog). Ikke følsomme, så de kræver ikke samtykke.
alter table public.profiler add column if not exists indstillinger jsonb
  check (indstillinger is null or (jsonb_typeof(indstillinger) = 'object' and pg_column_size(indstillinger) <= 4000));
