-- Mona: betalte bøger bag login, og forbrug af premium-stemmer (Azure).
-- Køres efter 20261207000000_konti.sql (workflowet "Server: Supabase" gør det selv).

-- ---------- Bøger ----------
-- "boeger" er privat: hele bøger, kun for Premium eller brugerens egen gratis serie.
-- "smagsproever" er offentlig: kun første kapitel af hver bog, så alle kan prøve.
-- Stierne er <serie>/bog<N>.md, fx after-the-trial/bog1.md. Filerne lægges op af workflowet.
insert into storage.buckets (id, name, public) values ('boeger', 'boeger', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('smagsproever', 'smagsproever', true) on conflict (id) do nothing;

-- Må den indloggede bruger læse hele serien? Premium (og operator) må alt, ellers kun den valgte gratis serie.
create function public.maa_laese_serie(p_serie text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.premium_til > now() from public.adgang a where a.id = (select auth.uid())), false)
      or exists (select 1 from public.profiler p where p.id = (select auth.uid()) and p.gratis_serie = p_serie);
$$;
revoke execute on function public.maa_laese_serie(text) from public, anon;
grant execute on function public.maa_laese_serie(text) to authenticated;

create policy "hele bøger: kun med adgang" on storage.objects for select to authenticated
  using (bucket_id = 'boeger' and public.maa_laese_serie((storage.foldername(name))[1]));
-- Ingen insert/update/delete-politikker: kun serveren (service-nøglen) lægger bøger op.

-- ---------- Premium-stemmer ----------
-- Tegn brugt pr. måned. Kun serveren (Edge Function "stemme") skriver her.
create table public.stemme_forbrug (
  bruger_id uuid not null references auth.users (id) on delete cascade,
  maaned text not null check (maaned ~ '^\d{4}-\d{2}$'),
  tegn integer not null default 0 check (tegn >= 0),
  primary key (bruger_id, maaned)
);
alter table public.stemme_forbrug enable row level security;
create policy "eget forbrug: læs" on public.stemme_forbrug for select to authenticated using ((select auth.uid()) = bruger_id);
revoke all on public.stemme_forbrug from anon;
revoke insert, update, delete on public.stemme_forbrug from authenticated;

-- Reserverer p_tegn tegn i denne måned, hvis der er plads under p_graense. Atomisk, så to samtidige
-- kald ikke kan snyde sig forbi grænsen. Negativt p_tegn giver tegn tilbage (hvis Azure fejlede).
-- Returnerer brugte tegn efter reservationen, eller -1 hvis grænsen ville blive overskredet.
create function public.reserver_stemme_tegn(p_bruger uuid, p_tegn integer, p_graense integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare m text := to_char(now() at time zone 'Europe/Copenhagen', 'YYYY-MM'); brugt integer;
begin
  insert into public.stemme_forbrug (bruger_id, maaned, tegn) values (p_bruger, m, 0) on conflict do nothing;
  update public.stemme_forbrug set tegn = greatest(0, tegn + p_tegn)
   where bruger_id = p_bruger and maaned = m and (p_tegn <= 0 or tegn + p_tegn <= p_graense)
   returning tegn into brugt;
  return coalesce(brugt, -1);
end $$;
revoke execute on function public.reserver_stemme_tegn(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.reserver_stemme_tegn(uuid, integer, integer) to service_role;
