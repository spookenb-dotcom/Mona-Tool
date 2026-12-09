-- Mona: betaling skifter fra Stripe til Polar (merchant of record).
-- Kolonnerne får neutrale navne, så de ikke er bundet til én betalingsudbyder.
-- Kun serveren skriver i adgang og betalinger, så ingen regler (RLS) ændres.

alter table public.adgang rename column stripe_customer_id to kunde_id;
alter table public.adgang rename column stripe_subscription_id to abonnement_id;
comment on column public.adgang.kunde_id is 'Polar-kundens id';
comment on column public.adgang.abonnement_id is 'Polar-abonnementets id';
comment on column public.adgang.abonnement_status is 'Polars status: active, past_due, canceled ...';

alter table public.betalinger rename column stripe_session_id to betaling_id;
comment on column public.betalinger.betaling_id is 'Polar-ordrens id (et årskort tælles kun én gang pr. ordre)';

-- Kaldes af webhooken, når et årskort er betalt. Lægger 365 dage til (fra i dag eller fra nuværende slutdato)
-- og kun én gang pr. ordre, selv hvis Polar sender beskeden flere gange. Samme signatur som før.
create or replace function public.registrer_aarskort(p_session text, p_bruger uuid, p_beloeb integer, p_valuta text, p_dage integer default 365)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.betalinger (betaling_id, bruger_id, produkt, beloeb_oere, valuta)
    values (p_session, p_bruger, 'aar', p_beloeb, p_valuta)
    on conflict (betaling_id) do nothing;
  if not found then return false; end if;
  update public.adgang
     set aarskort_til = greatest(now(), coalesce(aarskort_til, now())) + make_interval(days => p_dage),
         opdateret = now()
   where id = p_bruger;
  return true;
end $$;
revoke execute on function public.registrer_aarskort(text, uuid, integer, text, integer) from public, anon, authenticated;
grant execute on function public.registrer_aarskort(text, uuid, integer, text, integer) to service_role;
