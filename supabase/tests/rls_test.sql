-- Test af tabeller, rettigheder (RLS) og årskort. Køres mod en testdatabase med Supabase' auth-skema
-- (fx `supabase db reset` lokalt og derefter `psql -f supabase/tests/rls_test.sql`). Hver fejl stopper scriptet.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'a@x.dk', '{"navn":"Anna"}'),
  ('22222222-2222-2222-2222-222222222222', 'b@x.dk', '{}');

do $$ begin
  assert (select navn from public.profiler where id = '11111111-1111-1111-1111-111111111111') = 'Anna', 'profil oprettes med navn';
  assert (select count(*) from public.adgang) = 2, 'adgang oprettes';
end $$;

-- Som bruger A
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

do $$ begin
  assert (select count(*) from public.profiler) = 1, 'ser kun egen profil';
  assert (select count(*) from public.adgang) = 1, 'ser kun egen adgang';
end $$;

update public.profiler set gratis_serie = 'skagenlys', voksen = true where id = '11111111-1111-1111-1111-111111111111';
update public.profiler set navn = 'Hacker' where id = '22222222-2222-2222-2222-222222222222'; -- rammer 0 rækker

do $$ begin
  -- Gratis serie kan ikke skiftes
  begin
    update public.profiler set gratis_serie = 'dronningens-naetter' where id = auth.uid();
    raise exception 'FEJL: gratis serie blev skiftet';
  exception when raise_exception then
    if sqlerrm like 'FEJL%' then raise; end if;
  end;
  -- Kan ikke give sig selv Premium
  begin
    update public.adgang set aarskort_til = now() + interval '10 years' where id = auth.uid();
    raise exception 'FEJL: bruger kunne ændre adgang';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.adgang set operator = true where id = auth.uid();
    raise exception 'FEJL: bruger kunne gøre sig selv til operator';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.registrer_aarskort('cs_hack', auth.uid(), 0, 'dkk');
    raise exception 'FEJL: bruger kunne kalde registrer_aarskort';
  exception when insufficient_privilege then null;
  end;
  -- Følsomme valg kræver samtykke
  begin
    update public.profiler set praeferencer = '["krimi"]' where id = auth.uid();
    assert (select praeferencer from public.profiler where id = auth.uid()) is null, 'uden samtykke ryddes de';
  end;
end $$;

update public.profiler set praeferencer_samtykke = now(), praeferencer = '["krimi","kvinde-kvinde"]', maks_hede = 4 where id = auth.uid();
do $$ begin assert (select jsonb_array_length(praeferencer) from public.profiler where id = auth.uid()) = 2, 'med samtykke gemmes de'; end $$;
update public.profiler set praeferencer_samtykke = null where id = auth.uid();
do $$ begin
  assert (select praeferencer is null and maks_hede is null from public.profiler where id = auth.uid()), 'tilbagetrukket samtykke sletter';
end $$;

-- Som server (webhook)
reset role;
select set_config('request.jwt.claim.role', 'service_role', true);
set local role service_role;
do $$ declare t1 timestamptz; begin
  assert public.registrer_aarskort('cs_1', '11111111-1111-1111-1111-111111111111', 39900, 'dkk') = true;
  assert public.registrer_aarskort('cs_1', '11111111-1111-1111-1111-111111111111', 39900, 'dkk') = false, 'samme betaling tælles kun én gang';
  select aarskort_til into t1 from public.adgang where id = '11111111-1111-1111-1111-111111111111';
  assert t1 between now() + interval '364 days' and now() + interval '366 days', 'et år';
  assert public.registrer_aarskort('cs_2', '11111111-1111-1111-1111-111111111111', 39900, 'dkk');
  assert (select aarskort_til from public.adgang where id = '11111111-1111-1111-1111-111111111111') > t1 + interval '364 days', 'forlænges fra slutdato';
  update public.adgang set abonnement_til = now() + interval '1000 days' where id = '11111111-1111-1111-1111-111111111111';
  assert (select premium_til from public.adgang where id = '11111111-1111-1111-1111-111111111111') > now() + interval '999 days', 'premium_til = senest';
  update public.adgang set operator = true where id = '22222222-2222-2222-2222-222222222222';
  assert (select premium_til from public.adgang where id = '22222222-2222-2222-2222-222222222222') = 'infinity', 'operator = altid premium';
  update public.profiler set gratis_serie = 'isens-folk' where id = '11111111-1111-1111-1111-111111111111'; -- support må
end $$;

-- Slet konto: alt følger med
reset role;
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert not exists (select 1 from public.profiler where id = '11111111-1111-1111-1111-111111111111');
  assert not exists (select 1 from public.adgang where id = '11111111-1111-1111-1111-111111111111');
  assert not exists (select 1 from public.betalinger where bruger_id = '11111111-1111-1111-1111-111111111111');
end $$;

-- Anonym (ikke logget ind) ser intet
set local role anon;
do $$ begin
  begin perform 1 from public.profiler; raise exception 'FEJL: anon kunne læse profiler';
  exception when insufficient_privilege then null; end;
end $$;
select 'rls: alle test ok' as resultat;
rollback;
