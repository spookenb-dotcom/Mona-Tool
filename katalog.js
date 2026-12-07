// Mona – katalog over serier, præference-nøgleord og frie klassikere.
// Serierne følger udkastet "Mona – nye historiske novelleserier" (dec 2026).
  // Udgivne bøger står i serie.boeger (markdown under serier/, se serier.js). Bog 1 er udgivet i alle serier.
// Nøgleord beskriver læsesmag (hvad historien handler om), ikke hvem læseren er.
(function (root) {
  'use strict';
  const UDKAST = false; // første bog i hver serie er udgivet

  const GRUPPER = [
    { id: 'tid', navn: 'Tid og sted', navnEn: 'Time and place' },
    { id: 'stemning', navn: 'Stemning', navnEn: 'Mood' },
    { id: 'forhold', navn: 'Forhold i historien', navnEn: 'Relationships in the story' },
  ];
  const NOEGLEORD = [
    ['tid', '1700tal', '1700-tal', '18th century'], ['tid', '1800tal', '1800-tal', '19th century'], ['tid', '1900tal', '1900-tal', '20th century'],
    ['tid', 'hoffet', 'Hoffet', 'Royal court'], ['tid', 'krig', 'Krig', 'War'], ['tid', 'storby', 'Storby', 'Big city'], ['tid', 'kyst', 'Kyst', 'Coast'], ['tid', 'polar', 'Polar', 'Polar'],
    ['stemning', 'eventyr', 'Eventyr', 'Adventure'], ['stemning', 'krimi', 'Krimi', 'Mystery'], ['stemning', 'hyggelig', 'Hyggelig', 'Cosy'], ['stemning', 'spaending', 'Spænding', 'Suspense'],
    ['stemning', 'moerk', 'Mørk', 'Dark'], ['stemning', 'humor', 'Humor', 'Humour'], ['stemning', 'kunst', 'Kunst', 'Art'],
    ['forhold', 'ingen-romantik', 'Ingen romantik', 'No romance'], ['forhold', 'venskab', 'Venskab i centrum', 'Friendship at the centre'], ['forhold', 'langsom', 'Langsom kærlighed', 'Slow-burn love'],
    ['forhold', 'mand-mand', 'Mand og mand', 'Man and man'], ['forhold', 'kvinde-kvinde', 'Kvinde og kvinde', 'Woman and woman'], ['forhold', 'flere', 'Flere partnere', 'More than two lovers'],
    ['forhold', 'mand-kvinde', 'Mand og kvinde', 'Man and woman'],
  ].map(([gruppe, id, navn, navnEn]) => ({ gruppe, id, navn, navnEn }));

  // Hedeskala 0–5: hvor meget sanselighed og sex der er i bøgerne.
  const HEDE = ['Ingen romantik eller sex', 'Romantik uden sex', 'Kys og varme, døren lukkes', 'Sanselige scener', 'Tydelige sexscener', 'Meget erotisk'];
  const HEDE_EN = ['No romance or sex', 'Romance without sex', 'Kisses and warmth, the door closes', 'Sensual scenes', 'Explicit sex scenes', 'Very erotic'];
  const VOKSEN_FRA = 3; // hede 3–5 kræver 18+

  // lang: 'en' = engelsk hovedkatalog (vises først), 'da' = danske serier, som altid kan vælges.
  const SERIER = [
    { id: 'queens-nights', lang: 'en', titel: "The Queen's Nights", epoke: 'Copenhagen 1770–72', hede: [5, 5], farve: '#7a2f45',
      tone: 'Steamy, dangerous, court intrigue',
      beskrivelse: 'When the royal physician Struensee abolishes censorship in 1770, Copenhagen is flooded with scandalous pamphlets, and at court people live the way the pamphlets describe. Chambermaid Sophie Leth serves the young English-born queen, sees everything and takes what she wants while power slips.',
      noegleord: ['1700tal', 'hoffet', 'spaending', 'mand-kvinde', 'flere'],
      boeger: [{ nr: 1, titel: 'The Censor Falls', kilde: 'serier/queens-nights/bog1.md' }], antalBoeger: 5 },
    { id: 'midnight-montparnasse', lang: 'en', titel: 'Midnight in Montparnasse', epoke: 'Paris 1925–29', hede: [4, 4], farve: '#8a5a1f',
      tone: 'Festive, free-spirited, bittersweet',
      beskrivelse: 'An American pianist, a typist with bobbed hair and the heir to a cognac house share a flat on rue Delambre, and each other, in the years when Paris danced to jazz.',
      noegleord: ['1900tal', 'storby', 'flere', 'humor'],
      boeger: [{ nr: 1, titel: 'A Room on Rue Delambre', kilde: 'serier/midnight-montparnasse/bog1.md' }], antalBoeger: 4 },
    { id: 'light-at-grez', lang: 'en', titel: 'The Light at Grez', epoke: 'Grez-sur-Loing 1884–89', hede: [3, 4], farve: '#2f6b8a',
      tone: 'Bright, sensual, artistic',
      beskrivelse: 'A Swedish and an American painter meet at the inn by the bridge in Grez, at a time when the École des Beaux-Arts in Paris still turned women away. Between easels, river and summer nights they become lovers.',
      noegleord: ['1800tal', 'kunst', 'kvinde-kvinde'],
      boeger: [{ nr: 1, titel: 'The Inn by the Bridge', kilde: 'serier/light-at-grez/bog1.md' }], antalBoeger: 5 },
    { id: 'after-the-trial', lang: 'en', titel: 'After the Trial', epoke: 'London 1895–1910', hede: [3, 3], farve: '#3b3a5a',
      tone: 'Tense, warm, brave',
      beskrivelse: 'Bank clerk Arthur Pell and actor Daniel Rourke are secretly in love when Oscar Wilde is arrested in April 1895. The series follows them through the years when love between men could mean prison.',
      noegleord: ['1800tal', 'storby', 'spaending', 'mand-mand'],
      boeger: [{ nr: 1, titel: 'April 1895', kilde: 'serier/after-the-trial/bog1.md' }], antalBoeger: 5 },
    { id: 'letters-from-scutari', lang: 'en', titel: 'Letters from Scutari', epoke: 'Crimean War 1854–56', hede: [1, 2], farve: '#5a4a3a',
      tone: 'Quiet, heartfelt, war in the background',
      beskrivelse: 'Nurse Mary Hale writes letters home for Private John Ashworth, who cannot write himself. Love grows slowly, and only once trust is complete.',
      noegleord: ['1800tal', 'krig', 'langsom'],
      boeger: [{ nr: 1, titel: 'The Barrack Hospital', kilde: 'serier/letters-from-scutari/bog1.md' }], antalBoeger: 5 },
    { id: 'spinsters-of-bath', lang: 'en', titel: 'The Spinsters of Bath', epoke: 'Bath 1799–1805', hede: [0, 1], farve: '#4f6b2f',
      tone: 'Cosy mystery, sharp humour',
      beskrivelse: 'Two unmarried ladies who never wanted husbands share lodgings in Gay Street, solve the mysteries of fashionable Bath and build a lifelong partnership. The friendship is the heart of it.',
      noegleord: ['1700tal', 'krimi', 'hyggelig', 'humor', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'The Pump Room Affair', kilde: 'serier/spinsters-of-bath/bog1.md' }], antalBoeger: 4 },
    { id: 'the-long-night', lang: 'en', titel: 'The Long Night', epoke: 'Antarctica 1897–99', hede: [0, 0], farve: '#3b5b7a',
      tone: 'Harsh, comradely, moving',
      beskrivelse: 'In 1897 the Belgica sails from Antwerp and becomes the first ship to spend a winter in the Antarctic ice. Young Pieter Claes never fitted in at home, but in the long polar night he finds a crew held together by work, humour and trust.',
      noegleord: ['1800tal', 'polar', 'eventyr', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'Leaving Antwerp', kilde: 'serier/the-long-night/bog1.md' }], antalBoeger: 6 },
    { id: 'dronningens-naetter', lang: 'da', titel: 'Dronningens nætter', epoke: 'København 1770–72', hede: [5, 5], farve: '#7a2f45',
      tone: 'Lummer, farlig, hofintrige',
      beskrivelse: 'Da Struensee afskaffer censuren i 1770, oversvømmes København af frække skrifter, og ved hoffet lever man, som skrifterne beskriver. Kammerjomfru Sophie Leth ser alt og tager selv for sig, mens magten vakler.',
      noegleord: ['1700tal', 'hoffet', 'spaending', 'mand-kvinde', 'flere'],
      boeger: [{ nr: 1, titel: 'Censuren falder', kilde: 'serier/dronningens-naetter/bog1.md' }], antalBoeger: 5 },
    { id: 'jazz-paa-wivel', lang: 'da', titel: 'Jazz på Wivel', epoke: 'København 1923–29', hede: [4, 4], farve: '#8a5a1f',
      tone: 'Festlig, frisindet, bittersød',
      beskrivelse: 'En pianist, en sekretær med kortklippet hår og en nyrig grossererarving deler en lejlighed og hinanden i jazzens første år i København.',
      noegleord: ['1900tal', 'storby', 'flere', 'humor'],
      boeger: [{ nr: 1, titel: 'Første tone', kilde: 'serier/jazz-paa-wivel/bog1.md' }], antalBoeger: 4 },
    { id: 'skagenlys', lang: 'da', titel: 'Skagenlys', epoke: 'Skagen 1883–99', hede: [3, 4], farve: '#2f6b8a',
      tone: 'Lys, sanselig, kunstnerisk',
      beskrivelse: 'To malerinder mødes på Brøndums Hotel i 1883, da kvinder endnu ikke måtte gå på Kunstakademiet. Mellem staffelier, strand og sommernætter bliver de elskende.',
      noegleord: ['1800tal', 'kyst', 'kunst', 'kvinde-kvinde'],
      boeger: [{ nr: 1, titel: 'Brøndums gæster', kilde: 'serier/skagenlys/bog1.md' }], antalBoeger: 5 },
    { id: 'natlampen', lang: 'da', titel: 'Natlampen', epoke: 'København 1906–33', hede: [3, 3], farve: '#3b3a5a',
      tone: 'Spændt, varm, modig',
      beskrivelse: 'Bogholderen Aksel og skuespilleren Emil har et hemmeligt forhold, da "den store sædelighedssag" bryder ud i 1906. Serien følger dem frem til straffeloven af 1930.',
      noegleord: ['1900tal', 'storby', 'spaending', 'mand-mand'],
      boeger: [{ nr: 1, titel: 'Efteråret 1906', kilde: 'serier/natlampen/bog1.md' }], antalBoeger: 5 },
    { id: 'breve-fra-skansen', lang: 'da', titel: 'Breve fra skansen', epoke: 'Sønderjylland 1864', hede: [1, 2], farve: '#5a4a3a',
      tone: 'Stille, inderlig, krig i baggrunden',
      beskrivelse: 'Diakonissen Karen og menig Niels skriver sammen, fordi han ikke selv kan skrive. Kærligheden vokser først, når tilliden er fuldt opbygget.',
      noegleord: ['1800tal', 'krig', 'langsom'],
      boeger: [{ nr: 1, titel: 'Dannevirke', kilde: 'serier/breve-fra-skansen/bog1.md' }], antalBoeger: 5 },
    { id: 'froeknerne-paa-valloe', lang: 'da', titel: 'Frøknerne på Vallø', epoke: 'Vallø Stift 1738–70', hede: [0, 1], farve: '#4f6b2f',
      tone: 'Hyggelig krimi, skarp humor',
      beskrivelse: 'To stiftsdamer, som aldrig har villet giftes, løser mysterier på slottet og bygger et livslangt partnerskab. Venskabet er hovedsagen.',
      noegleord: ['1700tal', 'krimi', 'hyggelig', 'humor', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'Den første vinter', kilde: 'serier/froeknerne-paa-valloe/bog1.md' }], antalBoeger: 4 },
    { id: 'isens-folk', lang: 'da', titel: 'Isens folk', epoke: 'Nordøstgrønland 1906–08', hede: [0, 0], farve: '#3b5b7a',
      tone: 'Barsk, kammeratlig, rørende',
      beskrivelse: 'Danmark-ekspeditionen sejler i 1906 for at kortlægge Nordøstgrønland. Assistenten Ejnar Holm har aldrig passet ind derhjemme, men i isen finder han et fællesskab bygget på arbejde, humor og tillid.',
      noegleord: ['1900tal', 'polar', 'eventyr', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'Afrejsen', kilde: 'serier/isens-folk/bog1.md' }], antalBoeger: 6 },
  ];

  // Ophavsretsfrie klassikere (forfatteren død for over 70 år siden), som må scannes og læses frit. lang som i SERIER.
  const KLASSIKERE = [
    { lang: 'da', titel: 'Valdemar Seier', forfatter: 'B.S. Ingemann', noegleord: ['hoffet', 'spaending', 'krig', 'eventyr'] },
    { lang: 'da', titel: 'En Landsbydegns Dagbog', forfatter: 'Steen Steensen Blicher', noegleord: ['1700tal', 'moerk', 'mand-kvinde'] },
    { lang: 'da', titel: 'Præsten i Vejlbye', forfatter: 'Steen Steensen Blicher', noegleord: ['krimi', 'moerk'] },
    { lang: 'da', titel: 'Fru Marie Grubbe', forfatter: 'J.P. Jacobsen', noegleord: ['hoffet', 'mand-kvinde', 'flere'] },
    { lang: 'da', titel: 'Ved Vejen', forfatter: 'Herman Bang', noegleord: ['1800tal', 'moerk', 'langsom'] },
    { lang: 'da', titel: 'Stuk', forfatter: 'Herman Bang', noegleord: ['1800tal', 'storby', 'kunst'] },
    { lang: 'da', titel: 'Eventyr og Historier', forfatter: 'H.C. Andersen', noegleord: ['1800tal', 'eventyr', 'hyggelig'] },
    { lang: 'da', titel: 'Peder Paars', forfatter: 'Ludvig Holberg', noegleord: ['1700tal', 'humor', 'eventyr'] },
    { lang: 'da', titel: 'Jeppe på Bjerget', forfatter: 'Ludvig Holberg', noegleord: ['1700tal', 'humor'] },
    { lang: 'en', titel: 'Persuasion', forfatter: 'Jane Austen', noegleord: ['1800tal', 'langsom', 'mand-kvinde', 'kyst'] },
    { lang: 'en', titel: 'Northanger Abbey', forfatter: 'Jane Austen', noegleord: ['1700tal', 'humor', 'hyggelig', 'mand-kvinde'] },
    { lang: 'en', titel: 'The Picture of Dorian Gray', forfatter: 'Oscar Wilde', noegleord: ['1800tal', 'storby', 'moerk', 'kunst'] },
    { lang: 'en', titel: 'The Importance of Being Earnest', forfatter: 'Oscar Wilde', noegleord: ['1800tal', 'humor', 'storby'] },
    { lang: 'en', titel: 'Wuthering Heights', forfatter: 'Emily Brontë', noegleord: ['1800tal', 'moerk', 'mand-kvinde'] },
    { lang: 'en', titel: 'A Tale of Two Cities', forfatter: 'Charles Dickens', noegleord: ['1700tal', 'storby', 'spaending', 'krig'] },
    { lang: 'en', titel: 'Treasure Island', forfatter: 'Robert Louis Stevenson', noegleord: ['1700tal', 'eventyr', 'kyst', 'ingen-romantik'] },
    { lang: 'en', titel: 'Frankenstein', forfatter: 'Mary Shelley', noegleord: ['1700tal', 'moerk', 'polar', 'spaending'] },
  ];

  // Point = antal fælles nøgleord. Ved lige point bevares katalogets rækkefølge.
  function point(emne, praef) {
    const p = new Set(praef || []);
    return (emne.noegleord || []).filter(k => p.has(k)).length;
  }
  // Må serien vises? Dens laveste hede skal være højst brugerens maks, og hede 3+ kræver 18+.
  function passerHede(serie, maksHede, voksen) {
    if (!serie.hede) return true;
    const maks = voksen ? maksHede : Math.min(maksHede, VOKSEN_FRA - 1);
    return serie.hede[0] <= maks;
  }
  function anbefal(liste, praef, udelad, filter) {
    const ud = new Set(udelad || []);
    return liste
      .map((e, i) => ({ e, i, p: point(e, praef) }))
      .filter(x => !ud.has(x.e.id || x.e.titel) && (!filter || passerHede(x.e, filter.maksHede, filter.voksen)))
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .map(x => Object.assign({ point: x.p }, x.e));
  }
  function ordNavn(id, lang) { const k = NOEGLEORD.find(k => k.id === id); return k ? (lang === 'en' && k.navnEn ? k.navnEn : k.navn) : id; }
  function hedeNavn(h, lang) { return (lang === 'en' ? HEDE_EN : HEDE)[h]; }
  // Serier på ét sprog (rækkefølgen bevares: engelske først i SERIER).
  function paaSprog(lang, liste) { return (liste || SERIER).filter(s => (s.lang || 'da') === lang); }
  function hedeTekst(h) { return h[0] === h[1] ? String(h[0]) : h[0] + '–' + h[1]; }

  const api = { UDKAST, GRUPPER, NOEGLEORD, HEDE, HEDE_EN, VOKSEN_FRA, SERIER, KLASSIKERE, point, passerHede, anbefal, ordNavn, hedeNavn, hedeTekst, paaSprog };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MonaKatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
