# Konti og betaling i Mona Tool

Status: **rigtig login og betaling er bygget og klar til test** (Supabase + Stripe). Den aktiveres, når `config.js` er udfyldt.
Indtil da kører appen som prototype, hvor kontoen kun ligger på enheden, og betalingen er en test.
**Opsætning trin for trin: [OPSAETNING.md](OPSAETNING.md).**

## Modellen (freemium)

| | Gratis | Mona Plus (forslag: 49 kr./md eller 399 kr./år) |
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
- `betaling.js`: køb (`MonaBetaling.koeb`) og kundeportal. `TILSTAND` er `'stripe'`, når `config.js` er udfyldt, ellers `'demo'` med et test-kasseapparat.
- `config.js`, `server.js`: forbindelse til Supabase (`MonaServer`): login med kode på e-mail, profil, adgang og serverfunktioner.
- `supabase/`: database, adgangsregler og serverfunktioner. Se OPSAETNING.md.

Til lydbogsdelen: brug `MonaKonto.valgtStemme()`. Den giver altid en stemme, brugeren har adgang til
(`id: 'enhed'` betyder telefonens/Windows' egen tale), og `MonaKonto.kan('premiumStemmer')`.

## Sådan virker den rigtige løsning

- **Login:** e-mail med 6-cifret kode (Supabase Auth). Ingen adgangskode. Kontoen følger med på mobil og pc.
- **Database:** `profiler` (navn, gratis serie, stemme, 18+, og emner/hede kun med samtykke), `adgang` (Stripe-kunde,
  abonnement, årskort, `premium_til`) og `betalinger` (engangskøb). Brugeren kan kun læse sine egne rækker og kan aldrig
  selv ændre `adgang`. Den gratis serie kan kun vælges én gang.
- **Køb:** appen kalder `betaling-checkout`, som opretter en Stripe Checkout-side. Månedsabonnement betales med kort,
  Apple Pay eller Google Pay. Årskortet er et engangskøb, der også kan betales med MobilePay, og som ikke fornyes.
- **Premium tændes kun af webhooken** (`stripe-webhook`, med signaturtjek), ikke når brugeren kommer tilbage fra Stripe.
- **Opsigelse, kortskift og kvitteringer:** Stripes kundeportal (`betaling-portal`).
- **Slet konto:** `slet-konto` stopper abonnementet og sletter login, profil og adgang.
- **Operator** (test-/ejerkonto): alt låst op. Med server sættes `adgang.operator` kun i SQL Editor; i prototypen med operator-koden på `konto.html#operator`. Se OPSAETNING.md.
- E-bog-grænsen for gratisbrugere tælles stadig på enheden, fordi scanningen foregår helt lokalt.

**MobilePay:** Stripe understøtter MobilePay, men kun til enkeltbetalinger, ikke til løbende abonnement
([Stripe-dokumentation](https://docs.stripe.com/payments/mobilepay)). Derfor årskortet.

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
