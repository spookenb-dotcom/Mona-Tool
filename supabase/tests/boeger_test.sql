-- Test af betalte bøger (Storage-regler) og stemmeforbrug. Køres som rls_test.sql, efter migrationerne.
begin;
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'gratis@x.dk'),
  ('22222222-2222-2222-2222-222222222222', 'premium@x.dk'),
  ('33333333-3333-3333-3333-333333333333', 'operator@x.dk');
update public.profiler set gratis_serie = 'skagenlys' where id = '11111111-1111-1111-1111-111111111111';
update public.adgang set abonnement_til = now() + interval '30 days' where id = '22222222-2222-2222-2222-222222222222';
update public.adgang set operator = true where id = '33333333-3333-3333-3333-333333333333';
insert into storage.objects (bucket_id, name) values
  ('boeger', 'skagenlys/bog1.md'), ('boeger', 'after-the-trial/bog1.md'), ('smagsproever', 'after-the-trial/bog1.md');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Gratis bruger: kun sin egen serie
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
do $$ begin
  assert (select array_agg(name) from storage.objects where bucket_id = 'boeger') = array['skagenlys/bog1.md'], 'gratis: kun egen serie';
end $$;

-- Premium og operator: alt
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'boeger') = 2, 'premium: alle bøger'; end $$;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'boeger') = 2, 'operator: alle bøger'; end $$;

-- Kan ikke selv reservere stemmetegn
do $$ begin
  begin
    perform public.reserver_stemme_tegn(auth.uid(), -100000, 150000);
    raise exception 'FEJL: bruger kunne kalde reserver_stemme_tegn';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Udløbet Premium: ingen adgang
reset role;
update public.adgang set abonnement_til = now() - interval '1 day' where id = '22222222-2222-2222-2222-222222222222';
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'boeger') = 0, 'udløbet: ingen bøger'; end $$;

-- Ikke logget ind: ingen hele bøger
reset role;
set local role anon;
do $$ begin assert (select count(*) from storage.objects where bucket_id = 'boeger') = 0, 'anon: ingen bøger'; end $$;

-- Serveren: grænse for premium-stemmer
reset role;
set local role service_role;
do $$ declare u uuid := '22222222-2222-2222-2222-222222222222'; begin
  assert public.reserver_stemme_tegn(u, 100000, 150000) = 100000;
  assert public.reserver_stemme_tegn(u, 60000, 150000) = -1, 'over grænsen afvises';
  assert public.reserver_stemme_tegn(u, 50000, 150000) = 150000, 'præcis til grænsen';
  assert public.reserver_stemme_tegn(u, -2000, 150000) = 148000, 'tegn gives tilbage';
end $$;
select 'boeger: alle test ok' as resultat;
rollback;
