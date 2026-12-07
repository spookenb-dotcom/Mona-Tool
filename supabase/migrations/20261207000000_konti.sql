-- Mona Tool: konti, profiler og adgang (Premium).
-- Køres én gang i Supabase (SQL Editor eller `supabase db push`).
--
-- Princip: brugeren må læse sine egne rækker.
-- Operator: `update public.adgang set operator = true where id = (select id from auth.users where email = '...');` Adgang (Premium) kan KUN ændres af serveren
-- (Stripe-webhooken med service-nøglen), aldrig af appen selv.
-- Følsomme data: emner om forhold og hede-valg kan sige noget om seksualliv (GDPR art. 9).
-- De gemmes kun her, hvis brugeren har givet udtrykkeligt samtykke (praeferencer_samtykke).

-- ---------- Profil (det brugeren selv må rette) ----------
create table public.profiler (
  id uuid primary key references auth.users (id) on delete cascade,
  navn text not null default '' check (char_length(navn) <= 80),
  gratis_serie text check (char_length(gratis_serie) <= 80),
  voksen boolean not null default false,
  stemme text not null default 'enhed' check (char_length(stemme) <= 40),
  praeferencer jsonb,
  maks_hede smallint check (maks_hede between 0 and 5),
  praeferencer_samtykke timestamptz,
  oprettet timestamptz not null default now(),
  -- Følsomme valg må kun ligge her med samtykke.
  constraint praeferencer_kraever_samtykke check (
    praeferencer_samtykke is not null or (praeferencer is null and maks_hede is null)),
  constraint praeferencer_er_liste check (
    praeferencer is null or (jsonb_typeof(praeferencer) = 'array' and jsonb_array_length(praeferencer) <= 40))
);

-- ---------- Adgang (kun serveren skriver) ----------
create table public.adgang (
  id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text,
  abonnement_status text,                 -- Stripes status: active, past_due, canceled ...
  abonnement_til timestamptz,             -- slut på betalt periode for månedsabonnement
  opsagt boolean not null default false,  -- abonnementet stopper ved periodens slut
  aarskort_til timestamptz,               -- forudbetalt år (fx MobilePay), fornyes ikke
  operator boolean not null default false, -- test-/ejerkonto: alt låst op. Sættes kun i SQL Editor (se OPSAETNING.md)
  premium_til timestamptz generated always as (
    case when operator then 'infinity'::timestamptz else greatest(abonnement_til, aarskort_til) end) stored,
  opdateret timestamptz not null default now()
);

-- ---------- Gennemførte engangskøb (sikrer at et årskort kun tælles én gang) ----------
create table public.betalinger (
  stripe_session_id text primary key,
  bruger_id uuid not null references auth.users (id) on delete cascade,
  produkt text not null,
  beloeb_oere integer not null,
  valuta text not null,
  oprettet timestamptz not null default now()
);

alter table public.profiler enable row level security;
alter table public.adgang enable row level security;
alter table public.betalinger enable row level security;

create policy "egen profil: læs" on public.profiler for select to authenticated using ((select auth.uid()) = id);
create policy "egen profil: ret" on public.profiler for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "egen adgang: læs" on public.adgang for select to authenticated using ((select auth.uid()) = id);
create policy "egne betalinger: læs" on public.betalinger for select to authenticated using ((select auth.uid()) = bruger_id);
-- Ingen insert/update/delete-politikker på adgang og betalinger: kun service-nøglen (serveren) kan skrive.

revoke all on public.adgang, public.betalinger from anon;
revoke insert, update, delete on public.adgang, public.betalinger from authenticated;
revoke all on public.profiler from anon;
revoke insert, delete on public.profiler from authenticated;

-- Den gratis serie vælges én gang. Bagefter kan den kun ændres af serveren (fx af support).
create function public.laas_gratis_serie() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.gratis_serie is not null and new.gratis_serie is distinct from old.gratis_serie
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Den gratis serie er allerede valgt';
  end if;
  -- Trækkes samtykket tilbage, slettes de følsomme valg med det samme.
  if new.praeferencer_samtykke is null then
    new.praeferencer := null; new.maks_hede := null;
  end if;
  return new;
end $$;
create trigger laas_gratis_serie before update on public.profiler
  for each row execute function public.laas_gratis_serie();

-- Ny bruger: opret profil og en tom adgangsrække (gratis).
create function public.ny_bruger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiler (id, navn)
    values (new.id, left(coalesce(new.raw_user_meta_data ->> 'navn', ''), 80));
  insert into public.adgang (id) values (new.id);
  return new;
end $$;
create trigger ny_bruger after insert on auth.users
  for each row execute function public.ny_bruger();

-- Kaldes af webhooken, når et årskort er betalt. Lægger 365 dage til (fra i dag eller fra nuværende slutdato)
-- og kun én gang pr. Stripe-session, selv hvis Stripe sender beskeden flere gange.
create function public.registrer_aarskort(p_session text, p_bruger uuid, p_beloeb integer, p_valuta text, p_dage integer default 365)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.betalinger (stripe_session_id, bruger_id, produkt, beloeb_oere, valuta)
    values (p_session, p_bruger, 'aar', p_beloeb, p_valuta)
    on conflict (stripe_session_id) do nothing;
  if not found then return false; end if;
  update public.adgang
     set aarskort_til = greatest(now(), coalesce(aarskort_til, now())) + make_interval(days => p_dage),
         opdateret = now()
   where id = p_bruger;
  return true;
end $$;
revoke execute on function public.registrer_aarskort(text, uuid, integer, text, integer) from public, anon, authenticated;
grant execute on function public.registrer_aarskort(text, uuid, integer, text, integer) to service_role;
