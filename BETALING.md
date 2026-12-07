# Konti og betaling i Mona Tool

Status: **prototype**. Konti, abonnement og betaling virker i appen, men alt ligger i browserens `localStorage`
på den enkelte enhed, og betalingen er en test, hvor der ikke trækkes penge. Denne fil beskriver modellen,
hvad der er bygget, og hvad der skal til for at tage rigtige penge.

## Modellen (freemium)

| | Gratis | Premium (39 kr./md, pladsholder 29–49 kr.) |
|---|---|---|
| Stemme | Enhedens egen (telefon/Windows) | Premium AI-stemmer (Azure Neural, ElevenLabs) |
| E-bøger | 3 om måneden | Ubegrænset |
| Novelleserier | Én serie gratis, valgt ved oprettelse | Alle serier |
| Synkronisering | Nej | Mobil og pc |

Ved oprettelse bekræfter brugeren evt. at være fyldt 18, vælger emner (nøgleord i tre grupper: tid og sted, stemning,
forhold i historien) og hvor meget hede (0–5) der må være. Uden 18+ vises højst hede 2. Derefter vises de tre bedst
matchende serier, og brugeren vælger én gratis. Bagefter kommer anbefalinger: andre serier (første kapitel gratis,
hele serien med Premium) og ophavsretsfrie klassikere, der frit må scannes. Flowet følger serie-udkastet
(Claude Doc "Mona Tool – nye historiske novelleserier").

## Filer

- `konto.html`, `konto-side.js`, `konto.css`: oprettelse og siden *Min konto*.
- `konto.js`: konto, planer, stemmer og adgangsregler (`MonaKonto`). Tilføjer kontoknappen i toppen og
  stopper *Lav e-bog*, når gratis-grænsen er nået. Ren logik kan testes med `node test/konto.test.js`.
- `katalog.js`: de 7 serier fra udkastet, nøgleord, hedeskala, klassikere og anbefalinger (`MonaKatalog`).
  Bøgerne er ikke skrevet endnu (`UDKAST = true`).
- `betaling.js`: betalings-stub (`MonaBetaling`). `TILSTAND = 'demo'` viser et test-kasseapparat.

Til lydbogsdelen: brug `MonaKonto.valgtStemme()`. Den giver altid en stemme, brugeren har adgang til
(`id: 'enhed'` betyder telefonens/Windows' egen tale), og `MonaKonto.kan('premiumStemmer')`.

## Hvad en rigtig opsætning kræver

### 1. En server med rigtige konti
Grænser i browseren kan brugeren selv slå fra. Det er fint i en prototype, men ikke når der er penge involveret.
- Login: fx e-mail med engangslink, eller "Log ind med Google/Apple". Færdige tjenester som Supabase Auth,
  Firebase Auth eller Clerk sparer meget arbejde.
- Database med `brugere` (id, e-mail, præferencer, gratis serie) og `abonnementer`
  (stripe_customer_id, status, periode_slut).
- Serveren afgør adgang. Appen spørger `GET /api/mig` og får fx `{plan:'premium', til:'2027-01-06'}`.
- 18+-tjekket er i prototypen kun et flueben. Til rigtig drift med hede 3–5 bør alder bekræftes ved login,
  og eksplicitte serier kan støde på App Store/Google Play-regler.
- Seriernes tekst og lyd må kun udleveres af serveren til brugere, der har adgang (fx tidsbegrænsede download-links).
- Premium-stemmer kører på serveren, så API-nøglerne til Azure/ElevenLabs aldrig ligger i appen.

### 2. Stripe
1. Opret en Stripe-konto (dansk virksomhed/CVR, bankkonto) og et produkt *Mona Premium* med en månedlig pris i DKK, inkl. moms.
2. `POST /api/betaling/checkout`: serveren opretter en **Checkout Session** (`mode: 'subscription'`) og sender
   brugeren til Stripes betalingsside. Erstat stubben i `betaling.js` (koden står allerede som kommentar).
3. **Webhook** (`/api/stripe/webhook`, med signaturtjek): lyt på `checkout.session.completed`,
   `customer.subscription.updated`, `customer.subscription.deleted` og `invoice.payment_failed`, og opdater
   abonnementet i databasen. Premium aktiveres først her, ikke når brugeren kommer tilbage fra betalingssiden.
4. `POST /api/betaling/portal`: **Customer Portal**, hvor brugeren selv opsiger, skifter kort og henter kvitteringer.
5. Hemmelige nøgler (`sk_live_…`, webhook-secret) ligger kun på serveren som miljøvariabler, aldrig i repoet.
6. Test først med testnøgler og kortet 4242 4242 4242 4242.

**MobilePay:** Stripe understøtter MobilePay, men kun til enkeltbetalinger, ikke til løbende abonnement
([Stripe-dokumentation](https://docs.stripe.com/payments/mobilepay)). Abonnementet skal derfor betales med kort,
Apple Pay eller Google Pay. MobilePay kan bruges til engangskøb, fx køb af en enkelt serie eller 12 måneder forudbetalt.

### 3. Moms, vilkår og privatliv
- Priser til forbrugere skal vises inkl. 25 % moms. Stripe Tax kan beregne moms for salg til andre EU-lande.
- Handelsbetingelser med 14 dages fortrydelsesret (digitale ydelser kræver brugerens samtykke til, at levering starter straks),
  og nem opsigelse.
- Privatlivspolitik (GDPR): hvad gemmes (e-mail, præferencer, betalingsstatus), hvor, og hvordan man sletter sin konto.
  Kortdata håndteres udelukkende af Stripe.

### 4. Hvis appen kommer i Google Play eller App Store
- Android-APK'en, der installeres direkte, og web-appen må bruge Stripe uden videre.
- Google Play: i EØS må apps fra 2026 bruge alternativ betaling eller linke til egen hjemmeside ved siden af Googles egen.
  Google tager et servicegebyr (10 % af første 1 mio. USD om året, også på abonnementer) uanset betalingsmetode,
  plus 5 % ekstra hvis Googles egen betaling bruges ([Android Developers Blog, juni 2026](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html)).
  Undersøg reglerne igen før udgivelse.
- Apple App Store har tilsvarende, men egne, regler for digitale abonnementer.

### 5. Premium-stemmer
- Azure AI Speech (officiel, betalt API) til Christel/Jeppe. Lydbogsmodulet på pc'en bruger i dag den gratis,
  uofficielle Edge-tjeneste, som ikke er beregnet til et kommercielt produkt, så Premium skal bruge den officielle API.
- ElevenLabs til den mest naturlige fortæller. Begge afregnes pr. tegn, så en hel roman koster rigtige penge at
  læse op. Sæt et loft pr. måned for Premium (fx antal timer lyd) og cache færdige lydbøger, så samme bog
  ikke læses op to gange.
- Seriernes egne lydbøger produceres én gang og gemmes, så de ikke koster noget pr. lytter.
