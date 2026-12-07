// Mona Tool – katalog over serier, præference-nøgleord og frie klassikere.
// Serierne følger udkastet "Mona Tool – nye historiske novelleserier" (dec 2026).
  // Udgivne bøger står i serie.boeger (markdown under serier/, se serier.js). Bog 1 er udgivet i alle serier.
// Nøgleord beskriver læsesmag (hvad historien handler om), ikke hvem læseren er.
(function (root) {
  'use strict';
  const UDKAST = false; // første bog i hver serie er udgivet

  const GRUPPER = [
    { id: 'tid', navn: 'Tid og sted' },
    { id: 'stemning', navn: 'Stemning' },
    { id: 'forhold', navn: 'Forhold i historien' },
  ];
  const NOEGLEORD = [
    ['tid', '1700tal', '1700-tal'], ['tid', '1800tal', '1800-tal'], ['tid', '1900tal', '1900-tal'],
    ['tid', 'hoffet', 'Hoffet'], ['tid', 'krig', 'Krig'], ['tid', 'storby', 'Storby'], ['tid', 'kyst', 'Kyst'], ['tid', 'polar', 'Polar'],
    ['stemning', 'eventyr', 'Eventyr'], ['stemning', 'krimi', 'Krimi'], ['stemning', 'hyggelig', 'Hyggelig'], ['stemning', 'spaending', 'Spænding'],
    ['stemning', 'moerk', 'Mørk'], ['stemning', 'humor', 'Humor'], ['stemning', 'kunst', 'Kunst'],
    ['forhold', 'ingen-romantik', 'Ingen romantik'], ['forhold', 'venskab', 'Venskab i centrum'], ['forhold', 'langsom', 'Langsom kærlighed'],
    ['forhold', 'mand-mand', 'Mand og mand'], ['forhold', 'kvinde-kvinde', 'Kvinde og kvinde'], ['forhold', 'flere', 'Flere partnere'],
    ['forhold', 'mand-kvinde', 'Mand og kvinde'],
  ].map(([gruppe, id, navn]) => ({ gruppe, id, navn }));

  // Hedeskala 0–5: hvor meget sanselighed og sex der er i bøgerne.
  const HEDE = ['Ingen romantik eller sex', 'Romantik uden sex', 'Kys og varme, døren lukkes', 'Sanselige scener', 'Tydelige sexscener', 'Meget erotisk'];
  const VOKSEN_FRA = 3; // hede 3–5 kræver 18+

  const SERIER = [
    { id: 'dronningens-naetter', titel: 'Dronningens nætter', epoke: 'København 1770–72', hede: [5, 5], farve: '#7a2f45',
      tone: 'Lummer, farlig, hofintrige',
      beskrivelse: 'Da Struensee afskaffer censuren i 1770, oversvømmes København af frække skrifter, og ved hoffet lever man, som skrifterne beskriver. Kammerjomfru Sophie Leth ser alt og tager selv for sig, mens magten vakler.',
      noegleord: ['1700tal', 'hoffet', 'spaending', 'mand-kvinde', 'flere'],
      boeger: [{ nr: 1, titel: 'Censuren falder', kilde: 'serier/dronningens-naetter/bog1.md' }], antalBoeger: 5 },
    { id: 'jazz-paa-wivel', titel: 'Jazz på Wivel', epoke: 'København 1923–29', hede: [4, 4], farve: '#8a5a1f',
      tone: 'Festlig, frisindet, bittersød',
      beskrivelse: 'En pianist, en sekretær med kortklippet hår og en nyrig grossererarving deler en lejlighed og hinanden i jazzens første år i København.',
      noegleord: ['1900tal', 'storby', 'flere', 'humor'],
      boeger: [{ nr: 1, titel: 'Første tone', kilde: 'serier/jazz-paa-wivel/bog1.md' }], antalBoeger: 4 },
    { id: 'skagenlys', titel: 'Skagenlys', epoke: 'Skagen 1883–99', hede: [3, 4], farve: '#2f6b8a',
      tone: 'Lys, sanselig, kunstnerisk',
      beskrivelse: 'To malerinder mødes på Brøndums Hotel i 1883, da kvinder endnu ikke måtte gå på Kunstakademiet. Mellem staffelier, strand og sommernætter bliver de elskende.',
      noegleord: ['1800tal', 'kyst', 'kunst', 'kvinde-kvinde'],
      boeger: [{ nr: 1, titel: 'Brøndums gæster', kilde: 'serier/skagenlys/bog1.md' }], antalBoeger: 5 },
    { id: 'natlampen', titel: 'Natlampen', epoke: 'København 1906–33', hede: [3, 3], farve: '#3b3a5a',
      tone: 'Spændt, varm, modig',
      beskrivelse: 'Bogholderen Aksel og skuespilleren Emil har et hemmeligt forhold, da "den store sædelighedssag" bryder ud i 1906. Serien følger dem frem til straffeloven af 1930.',
      noegleord: ['1900tal', 'storby', 'spaending', 'mand-mand'],
      boeger: [{ nr: 1, titel: 'Efteråret 1906', kilde: 'serier/natlampen/bog1.md' }], antalBoeger: 5 },
    { id: 'breve-fra-skansen', titel: 'Breve fra skansen', epoke: 'Sønderjylland 1864', hede: [1, 2], farve: '#5a4a3a',
      tone: 'Stille, inderlig, krig i baggrunden',
      beskrivelse: 'Diakonissen Karen og menig Niels skriver sammen, fordi han ikke selv kan skrive. Kærligheden vokser først, når tilliden er fuldt opbygget.',
      noegleord: ['1800tal', 'krig', 'langsom'],
      boeger: [{ nr: 1, titel: 'Dannevirke', kilde: 'serier/breve-fra-skansen/bog1.md' }], antalBoeger: 5 },
    { id: 'froeknerne-paa-valloe', titel: 'Frøknerne på Vallø', epoke: 'Vallø Stift 1738–70', hede: [0, 1], farve: '#4f6b2f',
      tone: 'Hyggelig krimi, skarp humor',
      beskrivelse: 'To stiftsdamer, som aldrig har villet giftes, løser mysterier på slottet og bygger et livslangt partnerskab. Venskabet er hovedsagen.',
      noegleord: ['1700tal', 'krimi', 'hyggelig', 'humor', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'Den første vinter', kilde: 'serier/froeknerne-paa-valloe/bog1.md' }], antalBoeger: 4 },
    { id: 'isens-folk', titel: 'Isens folk', epoke: 'Nordøstgrønland 1906–08', hede: [0, 0], farve: '#3b5b7a',
      tone: 'Barsk, kammeratlig, rørende',
      beskrivelse: 'Danmark-ekspeditionen sejler i 1906 for at kortlægge Nordøstgrønland. Assistenten Ejnar Holm har aldrig passet ind derhjemme, men i isen finder han et fællesskab bygget på arbejde, humor og tillid.',
      noegleord: ['1900tal', 'polar', 'eventyr', 'venskab', 'ingen-romantik'],
      boeger: [{ nr: 1, titel: 'Afrejsen', kilde: 'serier/isens-folk/bog1.md' }], antalBoeger: 6 },
  ];

  // Ophavsretsfrie danske klassikere (forfatteren død for over 70 år siden), som må scannes og læses frit.
  const KLASSIKERE = [
    { titel: 'Valdemar Seier', forfatter: 'B.S. Ingemann', noegleord: ['hoffet', 'spaending', 'krig', 'eventyr'] },
    { titel: 'En Landsbydegns Dagbog', forfatter: 'Steen Steensen Blicher', noegleord: ['1700tal', 'moerk', 'mand-kvinde'] },
    { titel: 'Præsten i Vejlbye', forfatter: 'Steen Steensen Blicher', noegleord: ['krimi', 'moerk'] },
    { titel: 'Fru Marie Grubbe', forfatter: 'J.P. Jacobsen', noegleord: ['hoffet', 'mand-kvinde', 'flere'] },
    { titel: 'Ved Vejen', forfatter: 'Herman Bang', noegleord: ['1800tal', 'moerk', 'langsom'] },
    { titel: 'Stuk', forfatter: 'Herman Bang', noegleord: ['1800tal', 'storby', 'kunst'] },
    { titel: 'Eventyr og Historier', forfatter: 'H.C. Andersen', noegleord: ['1800tal', 'eventyr', 'hyggelig'] },
    { titel: 'Peder Paars', forfatter: 'Ludvig Holberg', noegleord: ['1700tal', 'humor', 'eventyr'] },
    { titel: 'Jeppe på Bjerget', forfatter: 'Ludvig Holberg', noegleord: ['1700tal', 'humor'] },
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
  function ordNavn(id) { const k = NOEGLEORD.find(k => k.id === id); return k ? k.navn : id; }
  function hedeTekst(h) { return h[0] === h[1] ? String(h[0]) : h[0] + '–' + h[1]; }

  const api = { UDKAST, GRUPPER, NOEGLEORD, HEDE, VOKSEN_FRA, SERIER, KLASSIKERE, point, passerHede, anbefal, ordNavn, hedeTekst };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MonaKatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
