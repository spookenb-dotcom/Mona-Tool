# Opsætning af rigtig login og betaling

Koden er klar. Det, der mangler, er konti og nøgler, som kun du kan oprette, fordi de er knyttet til dig og
dit firma. Følg trinene i rækkefølge. Alt foregår i **testtilstand**, så der trækkes ingen rigtige penge,
før du selv skifter til live (trin 8).

**Sælger:** The Social Blanket (enkeltmandsvirksomhed), CVR 46900006.

| Del | Tjeneste | Pris |
|---|---|---|
| Login og database | [Supabase](https://supabase.com), servere i EU (Frankfurt) | Gratis til test. Ca. 25 $/md (Pro) når der er rigtige kunder, fordi gratisprojekter sættes på pause efter en uge uden brug |
| Betaling | [Polar](https://polar.sh) som *merchant of record*: Polar sælger på vores vegne, opkræver og afregner EU-moms og sender kvitteringer | Intet fast. Gebyr pr. betaling, se [polar.sh/pricing](https://polar.sh/pricing) |
| E-mail med login-koder | one.com SMTP (`send.one.com`, port 465) fra support@thesocialblanket.dk | Med i webhotellet |
| Domæne | Fx .dk via en dansk udbyder | Ca. 50–100 kr./år |

Sådan hænger det sammen:

```
App (GitHub Pages / dit domæne)
  ├─ login med kode på e-mail ───────────► Supabase Auth
  ├─ læser egen profil og adgang ────────► Supabase database (RLS: kun egne rækker)
  └─ "Køb" ─► serverfunktion ─► Polar Checkout (betalingsside)
                                   │
                          Polar webhook ─► serverfunktion ─► tabellen "adgang" (Premium til og med dato)
```

Appen kan ikke selv give sig Premium. Det sker kun, når Polar har bekræftet betalingen til serveren med en signeret webhook.

---

## Trin 1. Supabase-projekt (10 min)

1. Opret en konto på [supabase.com](https://supabase.com) (log ind med GitHub er nemmest).
2. **New project**: navn `mona-tool`, region **Central EU (Frankfurt)**, og vælg en stærk databaseadgangskode.
   Gem adgangskoden, du skal bruge den i trin 4.
3. Når projektet er klar: **Project Settings → API** (eller *Connect*). Notér:
   - **Project URL**, fx `https://abcdefghijkl.supabase.co`. Bogstaverne før `.supabase.co` er dit **project ref**.
   - **anon public** nøglen (kan hedde *publishable key*). Den er offentlig og må ligge i appen.
   - Rør ikke **service_role**/*secret*-nøglen. Den skal ingen steder hen, serverfunktionerne får den automatisk.
4. **Account (dit billede øverst til højre) → Access Tokens → Generate new token**, navn `github`. Notér tokenet.

## Trin 2. Login-e-mails (10 min)

1. **Authentication → Sign In / Providers → Email**: slå *Email* til. *Confirm email* må gerne være til.
2. **Authentication → URL Configuration**:
   - *Site URL*: `https://spookenb-dotcom.github.io/Mona-Tool` (skift til dit domæne, når det er klar, fx `https://monatool.dk`).
   - *Redirect URLs*: tilføj `https://spookenb-dotcom.github.io/Mona-Tool/konto.html` (og senere `https://DIT-DOMÆNE/konto.html`).
3. **Authentication → Emails → Templates → Magic Link**. Appen beder om en 6-cifret kode, så skabelonen skal vise koden.
   Erstat emne og tekst med:
   - Emne: `Your Mona code: {{ .Token }} (Din Mona-kode)`
   - Tekst:
     ```html
     <h2>Your Mona login code</h2>
     <p style="font-size:28px;letter-spacing:4px"><b>{{ .Token }}</b></p>
     <p>Type this 6-digit code in Mona to log in. It works for one hour. If you did not ask for it, you can ignore this e-mail.</p>
     <hr>
     <p lang="da">Skriv den 6-cifrede kode i Mona for at logge ind. Koden virker i en time. Har du ikke bedt om den, kan du se bort fra denne mail.</p>
     ```
   Ingen link i mailen: appen bruger kun koden. Gør det samme med skabelonen **Confirm signup** (den bruges første gang en ny e-mail logger ind).
4. **Til test** behøver du ikke mere: Supabase sender selv mails, men kun til e-mails, der er medlemmer af
   dit Supabase-team, og kun få i timen. Test med din egen e-mail.
5. **Før rigtige brugere** skal mails sendes fra eget domæne. Mona bruger one.com's mailserver
   ([dashboard → Authentication → SMTP](https://supabase.com/dashboard/project/aasxuryxuzojzieqfsld/auth/smtp)):
   - *Enable custom SMTP*: til. Afsender `support@thesocialblanket.dk`, navn `Mona`. (kontakt@ er et alias uden adgangskode og kan ikke logge ind på SMTP.)
   - Host `send.one.com`, port `465`, brugernavn `support@thesocialblanket.dk`, adgangskode = postkassens adgangskode
     (tastes kun i dashboardet, aldrig i chat eller i repoet).
   - Gem, og hæv derefter *Rate limits → Emails sent per hour* (standard er lav), fx til 30.
   - Test: log ind med en e-mail, der ikke er med i Supabase-teamet. Kommer mailen ikke, se
     [Auth-loggen](https://supabase.com/dashboard/project/aasxuryxuzojzieqfsld/logs/auth-logs).

## Trin 3. Polar i sandbox (15 min)

Polar har en separat **sandbox** på [sandbox.polar.sh](https://sandbox.polar.sh) med egne konti, produkter og nøgler.
Der trækkes ingen rigtige penge. Serverfunktionerne bruger sandboxen, indtil hemmeligheden `POLAR_ENV` sættes til `production`.

1. Log ind på [sandbox.polar.sh](https://sandbox.polar.sh) (samme login som polar.sh) og opret en organisation, fx *The Social Blanket (test)*.
2. **Products → New product** to gange, valuta **DKK**, priser inkl. moms:
   - `Mona Plus – måned`: *Recurring*, **monthly**, 49 kr.
   - `Mona Plus – år`: *One-time*, 399 kr. Beskrivelse: *12 måneder Mona Plus, fornyes ikke*.
   Åbn hvert produkt og kopiér dets **id** (en UUID, står i adressen og under *⋯ → Copy ID*).
3. **Settings → Customer portal**: lad kunder opsige abonnement og skifte kort. **Settings → General**: logo og farve `#82304e`,
   og links til handelsbetingelser og privatlivspolitik
   (`https://spookenb-dotcom.github.io/Mona-Tool/handelsbetingelser.html` og `…/privatliv.html`).
4. **Settings → Developers → New token**: navn `mona-supabase`, rettigheder `checkouts:write`, `customer_sessions:write`,
   `subscriptions:write`, `products:read`, `orders:read`. Kopiér tokenet (`polar_oat_…`). Det er hemmeligt.
5. Til test: lav en rabatkode på 100 % under **Products → Discounts**, så kan hele flowet testes uden kort.
   Sandboxen tager også testkortet `4242 4242 4242 4242`.

## Trin 4. Læg serveren op med ét klik (5 min)

1. Gå til repoet på GitHub → **Settings → Secrets and variables → Actions → New repository secret**, og opret:

   | Navn | Værdi |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | tokenet fra trin 1.4 |
   | `SUPABASE_PROJECT_REF` | project ref fra trin 1.3 (fx `abcdefghijkl`) |
   | `SUPABASE_DB_PASSWORD` | databaseadgangskoden fra trin 1.2 |
   | `POLAR_ACCESS_TOKEN` | `polar_oat_…` fra trin 3.4 |
   | `POLAR_PRODUKT_MAANED` | id på *Mona Plus – måned* (trin 3.2) |
   | `POLAR_PRODUKT_AAR` | id på *Mona Plus – år* (trin 3.2) |
   | `POLAR_ENV` | `sandbox` (kan udelades; skift først til `production` i trin 8) |
   | `APP_URL` | `https://spookenb-dotcom.github.io/Mona-Tool` (uden / til sidst; skift til dit domæne senere) |

2. **Actions → "Server: Supabase" → Run workflow** (lad fluebenet ved database stå). Efter et par minutter er
   tabellerne og serverfunktionerne oppe. Opsummeringen viser adressen til webhooken.

## Trin 5. Polar-webhook (5 min)

1. Polar (stadig sandbox) → **Settings → Webhooks → Add endpoint**.
2. URL: `https://DIT-PROJECT-REF.supabase.co/functions/v1/polar-webhook` (for Mona: `https://aasxuryxuzojzieqfsld.supabase.co/functions/v1/polar-webhook`). Format: **Raw**. API-version: **2027-01** (samme som serverfunktionerne sender i `Polar-Version`-headeren).
3. Vælg hændelserne `order.paid`, `subscription.created`, `subscription.updated`, `subscription.active`,
   `subscription.canceled`, `subscription.uncanceled`, `subscription.revoked` og `subscription.past_due`.
4. Gem, og kopiér **Secret**. Opret GitHub-hemmeligheden `POLAR_WEBHOOK_SECRET` med den.
5. Kør **Server: Supabase** igen (fluebenet ved database kan fjernes).

## Trin 6. Kobl appen på (2 min)

Skriv **Project URL** og **anon public**-nøglen i `config.js`, eller send dem til Claude i projekttråden,
så gør Claude det. Begge er offentlige. Når filen er udfyldt og ligger på GitHub Pages, viser *Min konto* login
med kode og rigtig betaling. Står filen tom, kører appen videre som prototype.

## Trin 7. Test hele vejen (15 min)

Åbn `konto.html` på telefonen eller pc'en:

1. **Opret konto** med din egen e-mail. Du får en mail med en kode. Tast den.
2. **Abonnement:** sæt flueben ved handelsbetingelserne, tryk *49 kr. om måneden*. Betal med testkortet
   `4242 4242 4242 4242`, en udløbsdato i fremtiden og CVC `123` (eller 100 %-rabatkoden). Du sendes tilbage, og efter
   få sekunder står der *Mona Plus er aktiveret*.
3. **Opsig:** *Administrer abonnement* åbner Polars kundeportal. Opsig. Tilbage i appen står der *Opsagt. Stopper …*.
4. **Årskort:** opret en ny konto (anden e-mail), køb *399 kr. for et år*. Premium gælder 365 dage og fornyes ikke.
5. **Afvist kort:** prøv `4000 0000 0000 0002`. Der må ikke komme Premium.
6. **Anden enhed:** log ind med samme e-mail på en anden enhed. Serie og Premium følger med.
7. **Slet konto** under *Data*. Abonnementet stoppes, og kontoen forsvinder i Supabase (Authentication → Users).

Kan noget ikke lade sig gøre: Supabase → **Edge Functions → polar-webhook → Logs**, og Polar → **Settings → Webhooks → Deliveries**
(viser om Polar fik svar 200). Send fejlen til Claude.

## Bøger bag login

Når serveren kører, henter appen seriebøgerne fra Supabase i stedet for fra `serier/`:
- **Hele bøger** ligger i den private bucket `boeger`. Databasen udleverer kun en bog til en indlogget bruger med
  Mona Plus (eller operator), eller hvis serien er brugerens valgte gratis serie.
- **Smagsprøver** (kun første kapitel) ligger i den offentlige bucket `smagsproever`, så alle kan prøve.

Workflowet (trin 4) lægger bøgerne op, når *Læg seriernes bøger op* er slået til. Kør det igen, hver gang en ny bog er udgivet.
Billeder og billedlister (`billeder.json`) bliver på GitHub Pages; de er ikke hemmelige.

**Før lancering** skal de hele bøger væk fra det offentlige repo, ellers kan alle stadig læse dem på GitHub Pages:
1. Opret et **privat** repo, fx `mona-indhold`, og flyt mappen `serier/` derover (behold `billeder.json` i begge).
2. Lav et *fine-grained* GitHub-token med kun *Contents: Read* på det repo. Opret hemmelighederne
   `INDHOLD_REPO` (`spookenb-dotcom/mona-indhold`) og `INDHOLD_TOKEN` (tokenet) i Mona-Tool.
3. Slet `serier/*/bog*.md` i Mona-Tool og kør workflowet. Claude kan gøre trin 1 og 3 for dig.
Bemærk: gamle versioner ligger stadig i Git-historikken. Det er accepteret for de bøger, der allerede er udgivet;
nye bøger skal kun lægges i det private repo.

## Premium-stemmer (Azure)

Edge-stemmerne, som lydbog-værktøjet bruger gratis, er en uofficiel adgang og må ikke sælges. Mona Plus bruger derfor
Microsofts officielle **Azure Speech** (samme stemmer: Christel, Jeppe, Ava, Andrew).
1. [portal.azure.com](https://portal.azure.com) → opret konto (kort kræves, men de første 500.000 tegn om måneden er gratis).
2. **Create a resource** → *Speech* → region **West Europe** → prisniveau *Standard S0* (eller *Free F0* til test).
3. Åbn ressourcen → **Keys and Endpoint**: kopiér *KEY 1* og *Location/Region* (fx `westeurope`).
4. Opret GitHub-hemmelighederne `AZURE_SPEECH_KEY` og `AZURE_SPEECH_REGION`, og kør workflowet (trin 4).
5. Accepter Microsofts databehandleraftale (DPA) – den gælder automatisk for Azure-kunder; notér det i privatlivspolitikken.

Serverfunktionen `stemme` tjekker, at brugeren har Mona Plus, og stopper ved **150.000 tegn pr. måned** pr. bruger
(`supabase/functions/_shared/stemmer.js`). Teksten sendes til Microsoft for at blive læst op og gemmes ikke.
På pc'en kan lydbog-værktøjet bruge samme stemmer lovligt med `--motor azure` (se `lydbog/README.md`).

## Operator (test-/ejerkonto med alt låst op)

**Nu, i prototypen (før Supabase):** åbn `konto.html#operator` og tast operator-koden (du har fået den i projekttråden;
den står ikke i repoet, kun dens SHA-256). Så er alle funktioner, serier og stemmer låst op på den enhed.
*Slå operator fra* findes under Abonnement. Koden virker kun, så længe `config.js` er tom.

**Når serveren kører:** koden virker ikke længere. Operator gives i stedet til din e-mail i databasen, og kun dér:
1. Log ind i appen én gang med din e-mail, så kontoen findes.
2. Supabase → **SQL Editor** → kør:
   ```sql
   update public.adgang set operator = true
   where id = (select id from auth.users where email = 'DIN@EMAIL.DK');
   ```
3. Genindlæs *Min konto*. Der står *★ Operator*. Fjern igen med `operator = false`.

Brugere kan ikke selv sætte operator (databasen tillader kun serveren at ændre `adgang`), og operator-konti kan ikke købe.

## Trin 8. Før du tager rigtige penge

- [ ] **Domæne**: køb det i firmaets navn (CVR 46900006). Sæt det op under GitHub → Settings → Pages → *Custom domain*
      (udbyderen skal have en CNAME-linje til `spookenb-dotcom.github.io`). Opdatér *Site URL*, *Redirect URLs* (trin 2)
      og `APP_URL` (trin 4), og kør workflowet igen.
- [ ] **Egen e-mailafsender** (trin 2.5): one.com SMTP med support@thesocialblanket.dk (virker, testet 9. dec. 2026).
- [ ] **Handelsbetingelser og privatlivspolitik**: udfyld felterne i `[klammer]` i `handelsbetingelser.html` og `privatliv.html`
      (adresse, kontakt-e-mail, dato, e-mailudbyder, loft for premium-stemmer). Få dem gerne læst igennem. Skabelonerne er ikke juridisk rådgivning.
- [x] **Priser**: 49 kr./md og 399 kr./år er besluttet (9. dec. 2026). Ændrer du dem senere, så ret dem i Polar og i `konto.js` (`PLANER`) og handelsbetingelserne.
- [ ] **Moms**: en enkeltmandsvirksomhed skal momsregistreres, når salget forventes at overstige 50.000 kr. på 12 måneder
      (virk.dk). Priserne i appen er inkl. 25 % moms. Polar er merchant of record og afregner selv moms af salget til forbrugere (også i andre EU-lande); din indtægt er udbetalingen fra Polar. Spørg revisor, hvordan den bogføres.
- [ ] **Databehandleraftaler**: Supabase ([supabase.com/legal/dpa](https://supabase.com/legal/dpa)), Polar ([polar.sh/legal/privacy](https://polar.sh/legal/privacy)) og Microsoft Azure ([Microsoft Products and Services DPA](https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA), gælder automatisk).
- [ ] **Polar live** (kræver godkendelse fra ejeren). Sandbox-testen bestod 9. dec. 2026 (årskort med 100 %-kode, webhook og Premium virkede).
      1. På [polar.sh](https://polar.sh/dashboard/the-social-blanket): opret *Mona Plus – måned* (49 kr./md, abonnement) og
         *Mona Plus – år* (399 kr., engangskøb), begge i DKK inkl. moms. Notér de to produkt-id'er.
      2. *Settings → Developers*: nyt token uden udløb med disse rettigheder: checkouts:write, customer_sessions:write,
         subscriptions:write, customers:write, products:read (eller alle).
      3. *Settings → Webhooks*: endpoint `https://aasxuryxuzojzieqfsld.supabase.co/functions/v1/polar-webhook`, format *Raw*,
         hændelserne order.paid og subscription.created/updated/active/canceled/uncanceled/revoked/past_due. Kopiér hemmeligheden.
      4. I [Supabase → Edge Functions → Secrets](https://supabase.com/dashboard/project/aasxuryxuzojzieqfsld/functions/secrets):
         ret `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_PRODUKT_MAANED`, `POLAR_PRODUKT_AAR` og sæt `POLAR_ENV` = `production`.
         (Workflowet kopierer GitHub-hemmeligheder over disse, medmindre det køres med *funktioner* slået fra.
         Ret derfor også GitHub-hemmelighederne, eller slet dem.)
      5. Køb selv månedsabonnementet med et rigtigt kort, tjek at Mona Plus tændes, opsig i kundeportalen, og refundér i Polar.
      6. Fjern 100 %-koden MONATEST i sandbox, hvis testere ikke skal bruge den mere (den virker aldrig i live).
- [ ] **Hele bøger væk fra det offentlige repo** (se *Bøger bag login*).
- [ ] **Azure-stemmer** sat op (se *Premium-stemmer*). ElevenLabs-stemmen i appen er ikke koblet på endnu; skjul den eller
      opret en betalt ElevenLabs-plan, før den sælges.
- [ ] **Signeringsnøglen til Android** (`mona-tool.keystore` + adgangskode) har mindst to sikre kopier uden for projektet,
      fx en USB-nøgle i skuffen og en adgangskode-manager. Mister du den, kan appen aldrig opdateres; lækker den, kan andre
      lave falske opdateringer. Brug *Play App Signing*, hvis appen kommer i Google Play.
- [ ] **Supabase Pro**, så projektet ikke går i dvale.
- [ ] **18+**: i dag er det brugerens egen erklæring. Overvej MitID-aldersbekræftelse, før hede 3–5-serierne udgives,
      og tjek reglerne, hvis appen kommer i Google Play/App Store.

## Hvad gemmes hvor (GDPR)

- **Kun på enheden**: scannede sider, tekst, e-bøger og lydbøger. Emner og hede-valg, medmindre brugeren sætter flueben ved
  *Gem mine emner på min konto*.
- **Supabase (EU)**: e-mail, fornavn, gratis serie, valgt stemme, 18+-erklæring, abonnementsstatus og Polar-kundenummer.
  Emner og hede kun med udtrykkeligt samtykke. Tabellen tillader ikke at gemme dem uden samtykke, og trækkes samtykket
  tilbage, sletter databasen dem med det samme.
- **Supabase Storage**: seriebøgerne (ingen persondata). **Stemmeforbrug**: antal tegn pr. bruger pr. måned.
- **Microsoft Azure (EU)**: tekst, der læses op med en premium-stemme. Behandles kun, gemmes ikke.
- **GitHub Pages** (hjemmesiden og appens filer): IP-adresser i GitHubs serverlogs. Ingen sporings-cookies.
- **Polar** (merchant of record, bruger Stripe til kortbetalingen): betaling, kort og kvitteringer. Mona ser aldrig kortdata.
  Ordrer og kvitteringer bliver hos Polar i 5 år (bogføringsloven), også når en konto slettes.

## Filer

- `supabase/migrations/…_konti.sql`: tabeller (`profiler`, `adgang`, `betalinger`), adgangsregler (RLS) og årskort-funktion.
- `supabase/migrations/…_polar.sql`: kolonnerne får neutrale navne (`kunde_id`, `abonnement_id`, `betaling_id`).
- `supabase/functions/betaling-checkout`: opretter Polar-betalingssiden.
- `supabase/functions/polar-webhook`: modtager Polars signerede beskeder og tænder/slukker Premium.
- `supabase/functions/betaling-portal`: Polars kundeportal (opsig, kort, kvitteringer).
- `supabase/functions/slet-konto`: sletter kontoen og stopper abonnementet.
- `supabase/functions/stemme`: premium-oplæsning med Azure (kun Mona Plus, månedligt loft).
- `supabase/migrations/…_boeger_og_stemmer.sql`: bøger bag login (Storage-regler) og stemmeforbrug.
- `supabase/boeger.mjs`: lægger bøger og smagsprøver op. `supabase/tests/boeger_test.sql`: test af reglerne.
- `supabase/functions/_shared/regler.js`: forretningsreglerne, testet med `node test/server.test.mjs`.
- `supabase/tests/rls_test.sql`: test af adgangsreglerne i databasen.
- `config.js`, `server.js`: appens forbindelse til Supabase. `betaling.js`: køb og kundeportal.
- `.github/workflows/supabase.yml`: lægger det hele op (trin 4).
