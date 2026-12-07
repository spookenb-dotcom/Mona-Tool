# Opsætning af rigtig login og betaling

Koden er klar. Det, der mangler, er konti og nøgler, som kun du kan oprette, fordi de er knyttet til dig og
dit firma. Følg trinene i rækkefølge. Alt foregår i **testtilstand**, så der trækkes ingen rigtige penge,
før du selv skifter til live (trin 8).

**Sælger:** The Social Blanket (enkeltmandsvirksomhed), CVR 46900006.

| Del | Tjeneste | Pris |
|---|---|---|
| Login og database | [Supabase](https://supabase.com), servere i EU (Frankfurt) | Gratis til test. Ca. 25 $/md (Pro) når der er rigtige kunder, fordi gratisprojekter sættes på pause efter en uge uden brug |
| Betaling | [Stripe](https://stripe.com/dk) med kort, Apple Pay, Google Pay og MobilePay | Intet fast. Gebyr pr. betaling, se [stripe.com/dk/pricing](https://stripe.com/dk/pricing). MobilePay har sit eget gebyr |
| E-mail med login-koder | Fx [Brevo](https://www.brevo.com) eller [Resend](https://resend.com) | Gratis op til nogle hundrede mails om dagen |
| Domæne | Fx .dk via en dansk udbyder | Ca. 50–100 kr./år |

Sådan hænger det sammen:

```
App (GitHub Pages / dit domæne)
  ├─ login med kode på e-mail ───────────► Supabase Auth
  ├─ læser egen profil og adgang ────────► Supabase database (RLS: kun egne rækker)
  └─ "Køb" ─► serverfunktion ─► Stripe Checkout (betalingsside)
                                   │
                         Stripe webhook ─► serverfunktion ─► tabellen "adgang" (Premium til og med dato)
```

Appen kan ikke selv give sig Premium. Det sker kun, når Stripe har bekræftet betalingen til serveren.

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
   - Emne: `Din kode til Mona: {{ .Token }}`
   - Tekst:
     ```html
     <h2>Log ind på Mona</h2>
     <p>Din kode er: <strong style="font-size:24px;letter-spacing:4px">{{ .Token }}</strong></p>
     <p>Eller tryk her: <a href="{{ .ConfirmationURL }}">Log ind</a></p>
     <p>Koden virker i en time. Har du ikke bedt om den, kan du se bort fra denne mail.</p>
     ```
   Gør det samme med skabelonen **Confirm signup** (den bruges første gang en ny e-mail logger ind).
4. **Til test** behøver du ikke mere: Supabase sender selv mails, men kun til e-mails, der er medlemmer af
   dit Supabase-team, og kun få i timen. Test med din egen e-mail.
5. **Før rigtige brugere** skal mails sendes fra dit eget domæne: opret en gratis konto hos fx Brevo eller Resend,
   bekræft domænet (de giver dig nogle DNS-linjer, du indsætter hos domæneudbyderen), og indtast SMTP-oplysningerne
   under **Authentication → Emails → SMTP Settings**. Afsender fx `Mona <login@DIT-DOMÆNE>`.

## Trin 3. Stripe i testtilstand (20 min)

1. Opret en konto på [stripe.com/dk](https://dashboard.stripe.com/register). Land: **Danmark**.
   Du kan teste med det samme. Virksomhedsoplysningerne (enkeltmandsvirksomhed, CVR 46900006, bankkonto, MitID)
   skal først udfyldes, når du vil tage rigtige penge.
2. Sørg for at **Test mode** (eller *Sandbox*) er slået til øverst i Stripe Dashboard i alle de følgende trin.
3. **Product catalog → Add product**: navn `Mona Plus`. Tilføj to priser:
   - **49,00 DKK, Recurring, Monthly**. Under *Include tax in price* vælg **Yes** (prisen er inkl. moms).
   - **399,00 DKK, One-off**, også inkl. moms. Beskrivelse: *12 måneder Mona Plus, fornyes ikke*.
   Klik på hver pris og notér dens id. Den starter med `price_`.
4. **Settings → Payments → Payment methods**: slå **Cards**, **Apple Pay**, **Google Pay** og **MobilePay** til.
   (MobilePay kan kun bruges til årskortet, fordi den ikke understøtter løbende træk. Stripe skjuler den selv ved abonnementet.)
5. **Settings → Billing → Customer portal**: slå til, at kunder kan *opsige abonnement* (ved periodens slut),
   *opdatere betalingsmetode* og se *fakturahistorik*. Indsæt links til handelsbetingelser og privatlivspolitik
   (`https://spookenb-dotcom.github.io/Mona-Tool/handelsbetingelser.html` og `…/privatliv.html`). Gem.
6. **Settings → Branding**: logo, farve `#2f5d50`. Ikonet vises også i MobilePay.
7. **Developers → API keys**: notér **Secret key** (`sk_test_…`). Den er hemmelig.

## Trin 4. Læg serveren op med ét klik (5 min)

1. Gå til repoet på GitHub → **Settings → Secrets and variables → Actions → New repository secret**, og opret:

   | Navn | Værdi |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | tokenet fra trin 1.4 |
   | `SUPABASE_PROJECT_REF` | project ref fra trin 1.3 (fx `abcdefghijkl`) |
   | `SUPABASE_DB_PASSWORD` | databaseadgangskoden fra trin 1.2 |
   | `STRIPE_SECRET_KEY` | `sk_test_…` fra trin 3.7 |
   | `STRIPE_PRIS_MAANED` | `price_…` for 49 kr./md |
   | `STRIPE_PRIS_AAR` | `price_…` for 399 kr./år |
   | `APP_URL` | `https://spookenb-dotcom.github.io/Mona-Tool` (uden / til sidst; skift til dit domæne senere) |

2. **Actions → "Server: Supabase" → Run workflow** (lad fluebenet ved database stå). Efter et par minutter er
   tabellerne og serverfunktionerne oppe. Opsummeringen viser adressen til webhooken.

## Trin 5. Stripe-webhook (5 min)

1. Stripe Dashboard (stadig testtilstand) → **Developers → Webhooks → Add endpoint** (eller *Add destination*).
2. URL: `https://DIT-PROJECT-REF.supabase.co/functions/v1/stripe-webhook`
3. Vælg hændelserne:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
4. Gem, og kopiér **Signing secret** (`whsec_…`). Opret GitHub-hemmeligheden `STRIPE_WEBHOOK_SECRET` med den.
5. Kør **Server: Supabase** igen (fluebenet ved database kan fjernes).

## Trin 6. Kobl appen på (2 min)

Skriv **Project URL** og **anon public**-nøglen i `config.js`, eller send dem til Claude i projekttråden,
så gør Claude det. Begge er offentlige. Når filen er udfyldt og ligger på GitHub Pages, viser *Min konto* login
med kode og rigtig betaling. Står filen tom, kører appen videre som prototype.

## Trin 7. Test hele vejen (15 min)

Åbn `konto.html` på telefonen eller pc'en:

1. **Opret konto** med din egen e-mail. Du får en mail med en kode. Tast den.
2. **Abonnement:** sæt flueben ved handelsbetingelserne, tryk *49 kr. om måneden*. Betal med testkortet
   `4242 4242 4242 4242`, en udløbsdato i fremtiden og CVC `123`. Du sendes tilbage, og efter få sekunder står der
   *Mona Plus er aktiveret*.
3. **Opsig:** *Administrer abonnement* åbner Stripes kundeportal. Opsig. Tilbage i appen står der *Opsagt. Stopper …*.
4. **Årskort med MobilePay:** opret en ny konto (anden e-mail fra dit team), køb *399 kr. for et år* og vælg MobilePay.
   I testtilstand viser Stripe en side, hvor du godkender eller afviser betalingen.
5. **Afvist kort:** prøv `4000 0000 0000 0002`. Der må ikke komme Premium.
6. **Anden enhed:** log ind med samme e-mail på en anden enhed. Serie og Premium følger med.
7. **Slet konto** under *Data*. Abonnementet stoppes, og kontoen forsvinder i Supabase (Authentication → Users).

Kan noget ikke lade sig gøre: Supabase → **Edge Functions → stripe-webhook → Logs**, og Stripe → **Developers → Webhooks**
(viser om Stripe fik svar 200). Send fejlen til Claude.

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
- [ ] **Egen e-mailafsender** (trin 2.5).
- [ ] **Handelsbetingelser og privatlivspolitik**: udfyld felterne i `[klammer]` i `handelsbetingelser.html` og `privatliv.html`
      (adresse, kontakt-e-mail, dato, e-mailudbyder, loft for premium-stemmer). Få dem gerne læst igennem. Skabelonerne er ikke juridisk rådgivning.
- [ ] **Priser**: 49 kr./md og 399 kr./år er forslag. Ændrer du dem, så ret dem i Stripe og i `konto.js` (`PLANER`) og handelsbetingelserne.
- [ ] **Moms**: en enkeltmandsvirksomhed skal momsregistreres, når salget forventes at overstige 50.000 kr. på 12 måneder
      (virk.dk). Priserne i appen er inkl. 25 % moms. Sælger du til andre EU-lande, så overvej Stripe Tax (EU-moms/OSS).
- [ ] **Databehandleraftaler**: accepter Supabase' DPA (Project Settings → Legal/Compliance) og Stripes DPA (stripe.com/legal/dpa).
- [ ] **Stripe live**: udfyld virksomhedsoplysningerne i Stripe, slå testtilstand fra, og opret produktet, priserne,
      kundeportalen og webhooken igen i live (Stripe kan kopiere produkter fra test). Skift GitHub-hemmelighederne
      `STRIPE_SECRET_KEY` (`sk_live_…`), `STRIPE_PRIS_MAANED`, `STRIPE_PRIS_AAR` og `STRIPE_WEBHOOK_SECRET`, og kør workflowet.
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
- **Supabase (EU)**: e-mail, fornavn, gratis serie, valgt stemme, 18+-erklæring, abonnementsstatus og Stripe-kundenummer.
  Emner og hede kun med udtrykkeligt samtykke. Tabellen tillader ikke at gemme dem uden samtykke, og trækkes samtykket
  tilbage, sletter databasen dem med det samme.
- **Supabase Storage**: seriebøgerne (ingen persondata). **Stemmeforbrug**: antal tegn pr. bruger pr. måned.
- **Microsoft Azure (EU)**: tekst, der læses op med en premium-stemme. Behandles kun, gemmes ikke.
- **Stripe**: betaling, kort og kvitteringer. Mona ser aldrig kortdata. Kvitteringer bliver hos Stripe i 5 år (bogføringsloven),
  også når en konto slettes.

## Filer

- `supabase/migrations/…_konti.sql`: tabeller (`profiler`, `adgang`, `betalinger`), adgangsregler (RLS) og årskort-funktion.
- `supabase/functions/betaling-checkout`: opretter Stripe-betalingssiden.
- `supabase/functions/stripe-webhook`: modtager Stripes beskeder og tænder/slukker Premium.
- `supabase/functions/betaling-portal`: Stripes kundeportal (opsig, kort, kvitteringer).
- `supabase/functions/slet-konto`: sletter kontoen og stopper abonnementet.
- `supabase/functions/stemme`: premium-oplæsning med Azure (kun Mona Plus, månedligt loft).
- `supabase/migrations/…_boeger_og_stemmer.sql`: bøger bag login (Storage-regler) og stemmeforbrug.
- `supabase/boeger.mjs`: lægger bøger og smagsprøver op. `supabase/tests/boeger_test.sql`: test af reglerne.
- `supabase/functions/_shared/regler.js`: forretningsreglerne, testet med `node test/server.test.mjs`.
- `supabase/tests/rls_test.sql`: test af adgangsreglerne i databasen.
- `config.js`, `server.js`: appens forbindelse til Supabase. `betaling.js`: køb og kundeportal.
- `.github/workflows/supabase.yml`: lægger det hele op (trin 4).
