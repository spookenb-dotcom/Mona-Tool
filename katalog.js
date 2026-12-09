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
    ['tid', 'oldtid', 'Oldtid', 'Ancient world'], ['tid', 'middelalder', 'Middelalder', 'Middle Ages'], ['tid', 'renaessance', 'Renæssance', 'Renaissance'], ['tid', '1600tal', '1600-tal', '17th century'],
    ['tid', '1700tal', '1700-tal', '18th century'], ['tid', '1800tal', '1800-tal', '19th century'], ['tid', '1900tal', '1900-tal', '20th century'],
    ['tid', 'hoffet', 'Hoffet', 'Royal court'], ['tid', 'krig', 'Krig', 'War'], ['tid', 'storby', 'Storby', 'Big city'], ['tid', 'kyst', 'Kyst', 'Coast'], ['tid', 'polar', 'Polar', 'Polar'], ['tid', 'fjerne', 'Fjerne lande', 'Faraway lands'],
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
  // Google Play-udgaven (Android-appen sætter MonaPlay/ i user agent): Play tillader ikke eksplicit sex,
  // så her vises kun serier med højst hede 3, og der kan ikke købes noget i appen. Hede 4–5 findes kun på hjemmesiden.
  // Til test i en browser: localStorage.monaPlayTest = '1'.
  const PLAY = (() => { try { return /\bMonaPlay\//.test(root.navigator.userAgent || '') || root.localStorage.getItem('monaPlayTest') === '1'; } catch (e) { return false; } })();
  const MAKS_HEDE = PLAY ? 3 : 5;

  // lang: 'en' = engelsk hovedkatalog (vises først), 'da' = danske serier, som altid kan vælges.
  const ALLE_SERIER = [
    { id: 'queens-nights', lang: 'en', titel: "The Queen's Nights", epoke: 'Copenhagen 1770–72', hede: [5, 5], farve: '#7a2f45',
      tone: 'Steamy, dangerous, court intrigue',
      beskrivelse: 'When the royal physician Struensee abolishes censorship in 1770, Copenhagen is flooded with scandalous pamphlets, and at court people live the way the pamphlets describe. Chambermaid Sophie Leth serves the young English-born queen, sees everything and takes what she wants while power slips.',
      noegleord: ['1700tal', 'hoffet', 'spaending', 'mand-kvinde', 'flere'],
      omslag: {"commons": "Carolina Matilde by Peder Als.jpg", "fokusY": 0, "forskyd": 0.2},
      boeger: [{ nr: 1, titel: 'The Censor Falls', kilde: 'serier/queens-nights/bog1.md' }], antalBoeger: 5 },
    { id: 'midnight-montparnasse', lang: 'en', titel: 'Midnight in Montparnasse', epoke: 'Paris 1925–29', hede: [4, 4], farve: '#8a5a1f',
      tone: 'Festive, free-spirited, bittersweet',
      beskrivelse: 'An American pianist, a typist with bobbed hair and the heir to a cognac house share a flat on rue Delambre, and each other, in the years when Paris danced to jazz.',
      noegleord: ['1900tal', 'storby', 'flere', 'humor'],
      omslag: {"commons": "Aleksandr Yevgeniyevich Yakovlev - In the Cafe de la Rotonde, Paris - 35.637 - Museum of Fine Arts.jpg"},
      boeger: [{ nr: 1, titel: 'A Room on Rue Delambre', kilde: 'serier/midnight-montparnasse/bog1.md' }], antalBoeger: 4 },
    { id: 'light-at-grez', lang: 'en', titel: 'The Light at Grez', epoke: 'Grez-sur-Loing 1884–89', hede: [3, 4], farve: '#2f6b8a',
      tone: 'Bright, sensual, artistic',
      beskrivelse: 'A Swedish and an American painter meet at the inn by the bridge in Grez, at a time when the École des Beaux-Arts in Paris still turned women away. Between easels, river and summer nights they become lovers.',
      noegleord: ['1800tal', 'kunst', 'kvinde-kvinde'],
      omslag: {"commons": "On the Bridge at Grez .PNG"},
      boeger: [{ nr: 1, titel: 'The Inn by the Bridge', kilde: 'serier/light-at-grez/bog1.md' }], antalBoeger: 5 },
    { id: 'after-the-trial', lang: 'en', titel: 'After the Trial', epoke: 'London 1895–1910', hede: [3, 3], farve: '#3b3a5a',
      tone: 'Tense, warm, brave',
      beskrivelse: 'Bank clerk Arthur Pell and actor Daniel Rourke are secretly in love when Oscar Wilde is arrested in April 1895. The series follows them through the years when love between men could mean prison.',
      noegleord: ['1800tal', 'storby', 'spaending', 'mand-mand'],
      omslag: {"commons": "Arthur E Grimshaw The Strand 1899.jpg"},
      boeger: [{ nr: 1, titel: 'April 1895', kilde: 'serier/after-the-trial/bog1.md' }], antalBoeger: 5 },
    { id: 'letters-from-scutari', lang: 'en', titel: 'Letters from Scutari', epoke: 'Crimean War 1854–56', hede: [1, 2], farve: '#5a4a3a',
      tone: 'Quiet, heartfelt, war in the background',
      beskrivelse: 'Nurse Mary Hale writes letters home for Private John Ashworth, who cannot write himself. Love grows slowly, and only once trust is complete.',
      noegleord: ['1800tal', 'krig', 'langsom'],
      omslag: {"commons": "'One of the wards in the hospital at Scutari'. Wellcome M0007724.jpg"},
      boeger: [{ nr: 1, titel: 'The Barrack Hospital', kilde: 'serier/letters-from-scutari/bog1.md' }], antalBoeger: 5 },
    { id: 'spinsters-of-bath', lang: 'en', titel: 'The Spinsters of Bath', epoke: 'Bath 1799–1805', hede: [0, 1], farve: '#4f6b2f',
      tone: 'Cosy mystery, sharp humour',
      beskrivelse: 'Two unmarried ladies who never wanted husbands share lodgings in Gay Street, solve the mysteries of fashionable Bath and build a lifelong partnership. The friendship is the heart of it.',
      noegleord: ['1700tal', 'krimi', 'hyggelig', 'humor', 'venskab', 'ingen-romantik'],
      omslag: {"commons": "Thomas Rowlandson - Comforts of Bath- The Pump Room - Google Art Project.jpg"},
      boeger: [{ nr: 1, titel: 'The Pump Room Affair', kilde: 'serier/spinsters-of-bath/bog1.md' }], antalBoeger: 4 },
    { id: 'the-long-night', lang: 'en', titel: 'The Long Night', epoke: 'Antarctica 1897–99', hede: [0, 0], farve: '#3b5b7a',
      tone: 'Harsh, comradely, moving',
      beskrivelse: 'In 1897 the Belgica sails from Antwerp and becomes the first ship to spend a winter in the Antarctic ice. Young Pieter Claes never fitted in at home, but in the long polar night he finds a crew held together by work, humour and trust.',
      noegleord: ['1800tal', 'polar', 'eventyr', 'venskab', 'ingen-romantik'],
      omslag: {"commons": "Belgica schiff.jpg"},
      boeger: [{ nr: 1, titel: 'Leaving Antwerp', kilde: 'serier/the-long-night/bog1.md' }], antalBoeger: 6 },
    { id: "tomb-builders-scribe", lang: 'en', titel: "The Tomb Builders' Scribe", epoke: "Deir el-Medina, c. 1157 BC", hede: [1, 1], farve: "#8a5a2a",
      tone: "Mystery, warm, a slow first love",
      beskrivelse: "In the walled village of the craftsmen who carve the pharaohs' tombs, young scribe Hori weighs the copper chisels and writes down the truth, even when the rations stop coming and the workmen stage the first strike in history.",
      noegleord: ["oldtid", "fjerne", "krimi", "langsom", "mand-kvinde"],
      omslag: {"commons": "Sennedjem and Iineferti in the Fields of Iaru MET DT11771.jpg"},
      boeger: [{ nr: 1, titel: "The Village of the Workmen", kilde: 'serier/tomb-builders-scribe/bog1.md' }], antalBoeger: 5 },
    { id: "lamps-of-pompeii", lang: 'en', titel: "The Lamps of Pompeii", epoke: "Pompeii, AD 62–79", hede: [2, 2], farve: "#7a2f2f",
      tone: "Warm, sensual, bittersweet",
      beskrivelse: "After the great earthquake of AD 62, freedwoman Caesia Prima must rebuild her street bar, and a sign painter who works by lamplight offers more than paint. They have seventeen years before Vesuvius.",
      noegleord: ["oldtid", "storby", "langsom", "mand-kvinde"],
      omslag: {"commons": "Pompei - Sappho - MAN.jpg"},
      boeger: [{ nr: 1, titel: "The Year the Earth Shook", kilde: 'serier/lamps-of-pompeii/bog1.md' }, { nr: 2, titel: "The Emperor Sings", kilde: 'serier/lamps-of-pompeii/bog2.md' }], antalBoeger: 5 },
    { id: "winter-market", lang: 'en', titel: "The Winter Market", epoke: "Viking York, AD 952", hede: [1, 1], farve: "#3f5466",
      tone: "Adventure, first love, friendship",
      beskrivelse: "When King Eric Bloodaxe sails back into Jórvík, comb-maker's daughter Aífe and silversmith's apprentice Ketil set out to find a stolen coin die before an innocent man loses his hand.",
      noegleord: ["middelalder", "eventyr", "venskab", "mand-kvinde"],
      omslag: {"commons": "Otto Bache - Vikingernes hjemkomst - 1879.png"},
      boeger: [{ nr: 1, titel: "The King Comes Back", kilde: 'serier/winter-market/bog1.md' }], antalBoeger: 5 },
    { id: "house-of-wisdom", lang: 'en', titel: "The House of Wisdom", epoke: "Baghdad, AD 830", hede: [1, 1], farve: "#2f5a5a",
      tone: "Clever, warm, a gentle mystery",
      beskrivelse: "Young copyist Idris comes to the caliph's library in Baghdad, where Greek books are being turned into Arabic. When a priceless manuscript disappears, a paper-seller's daughter helps him follow the trail.",
      noegleord: ["middelalder", "fjerne", "storby", "krimi", "venskab"],
      omslag: {"commons": "Maqamat hariri.jpg"},
      boeger: [{ nr: 1, titel: "The Greek Book", kilde: 'serier/house-of-wisdom/bog1.md' }], antalBoeger: 4 },
    { id: "glass-of-chartres", lang: 'en', titel: "The Glass of Chartres", epoke: "Chartres, 1194–1220", hede: [2, 2], farve: "#24407a",
      tone: "Artistic, slow-burn, luminous",
      beskrivelse: "After fire destroys the cathedral of Chartres, glass apprentice Étienne and the master's daughter Aude, who secretly paints the faces, begin to fill a new church with light, and fall in love over the blue glass.",
      noegleord: ["middelalder", "kunst", "langsom", "mand-kvinde"],
      omslag: {"commons": "Chartres - cathédrale - ND de la belle verrière.JPG"},
      boeger: [{ nr: 1, titel: "After the Fire", kilde: 'serier/glass-of-chartres/bog1.md' }], antalBoeger: 5 },
    { id: "gold-caravan", lang: 'en', titel: "The Gold Caravan", epoke: "Mali to Cairo, 1324", hede: [0, 0], farve: "#8a6a1f",
      tone: "Epic, moving, adventurous",
      beskrivelse: "Sixteen-year-old griot Fode crosses the Sahara with Mansa Musa's legendary pilgrimage, sent to carry the words of the journey so that Mali will never forget it.",
      noegleord: ["middelalder", "fjerne", "eventyr", "venskab", "ingen-romantik"],
      omslag: {"commons": "Catalan Atlas BNF Sheet 6 Mansa Musa (cropped).jpg"},
      boeger: [{ nr: 1, titel: "The Road to Cairo", kilde: 'serier/gold-caravan/bog1.md' }], antalBoeger: 4 },
    { id: "workshop-via-larga", lang: 'en', titel: "The Workshop on Via Larga", epoke: "Florence, 1494–98", hede: [2, 2], farve: "#5a3a5a",
      tone: "Tender, tense, full of colour",
      beskrivelse: "Painter's apprentices Tommaso and Niccolò fall in love in Florence just as the Medici fall and the friar Savonarola's boys go from door to door collecting vanities to burn.",
      noegleord: ["renaessance", "storby", "kunst", "spaending", "mand-mand"],
      omslag: {"commons": "Fra Filippo Lippi - Madonna and Child with two Angels - Uffizi.jpg", "fokusY": 0, "forskyd": 0.22},
      boeger: [{ nr: 1, titel: "The Year of the Bonfire", kilde: 'serier/workshop-via-larga/bog1.md' }, { nr: 2, titel: "The Ordeal by Fire", kilde: 'serier/workshop-via-larga/bog2.md' }], antalBoeger: 5 },
    { id: "tulip-clerk", lang: 'en', titel: "The Tulip Clerk", epoke: "Haarlem, 1636–37", hede: [1, 1], farve: "#9a3a4a",
      tone: "Cosy, witty, a late love",
      beskrivelse: "Notary's widow Margriet runs her late husband's office in all but name, and when Haarlem goes mad for tulip bulbs nobody has ever seen, she is the only one keeping her head.",
      noegleord: ["1600tal", "storby", "hyggelig", "humor", "langsom"],
      omslag: {"commons": "Johannes Vermeer - Woman in Blue Reading a Letter - WGA24657.jpg"},
      boeger: [{ nr: 1, titel: "The Wind Trade", kilde: 'serier/tulip-clerk/bog1.md' }], antalBoeger: 4 },
    { id: "snow-of-genroku", lang: 'en', titel: "The Snow of Genroku", epoke: "Edo, 1702–03", hede: [1, 1], farve: "#34445a",
      tone: "Quiet, suspenseful, aching",
      beskrivelse: "Every night widow Oyuki sells soba from her stall across the street from Lord Kira's mansion, and every night a quiet rice merchant eats slowly and watches the gate.",
      noegleord: ["1700tal", "fjerne", "storby", "spaending", "langsom", "mand-kvinde"],
      omslag: {"commons": "Hiroshige, Bikuni bridge in snow, Meisho Edo Hyakkei 114.jpg"},
      boeger: [{ nr: 1, titel: "The Rice Merchant", kilde: 'serier/snow-of-genroku/bog1.md' }], antalBoeger: 4 },
    { id: "mill-girls-lowell", lang: 'en', titel: "The Mill Girls of Lowell", epoke: "Lowell, 1834–36", hede: [1, 1], farve: "#6a4a3a",
      tone: "Spirited, warm, about friendship",
      beskrivelse: "Farm girl Abby Chase comes to the cotton mills of Lowell to pay for her brother's college, and finds friendship, a voice of her own and the courage to walk out when the wages are cut.",
      noegleord: ["1800tal", "storby", "venskab"],
      omslag: {"commons": "New England Factory Life – \"Bell Time\" – Drawn by Winslow Homer (Harper's Weekly, Vol. XII) MET DP875301.jpg"},
      boeger: [{ nr: 1, titel: "The Turnout", kilde: 'serier/mill-girls-lowell/bog1.md' }], antalBoeger: 5 },
    { id: "fire-year", lang: 'en', titel: "The Fire Year", epoke: "London, 1665–66", hede: [1, 1], farve: "#7a3a24",
      tone: "Dark, brave, tender",
      beskrivelse: "When his master flees the plague, apothecary's apprentice Ned keeps the shop open alone, and every night carries a basket to the girl shut up behind the red cross across the lane.",
      noegleord: ["1600tal", "storby", "moerk", "spaending", "mand-kvinde"],
      omslag: {"commons": "Peter Lely (1618-1680) - Ann Denham, Lady Morley - 922282 - National Trust.jpg"},
      boeger: [{ nr: 1, titel: "The Red Cross", kilde: 'serier/fire-year/bog1.md' }, { nr: 2, titel: "The East Wind", kilde: 'serier/fire-year/bog2.md' }], antalBoeger: 5 },
    { id: "codebreakers-hut", lang: 'en', titel: "The Codebreakers' Hut", epoke: "Bletchley Park, 1942–45", hede: [2, 2], farve: "#2f4a3f",
      tone: "Clever, romantic, secret",
      beskrivelse: "Shop girl Peggy solves the Telegraph crossword in under twelve minutes and finds herself at Bletchley Park, breaking German codes in a wooden hut next to a mathematician who can't dance.",
      noegleord: ["1900tal", "krig", "spaending", "langsom", "mand-kvinde"],
      omslag: {"commons": "Bletchley Park Mansion.jpg"},
      boeger: [{ nr: 1, titel: "Twelve Minutes", kilde: 'serier/codebreakers-hut/bog1.md' }, { nr: 2, titel: "Nothing to Report", kilde: 'serier/codebreakers-hut/bog2.md' }], antalBoeger: 5 },
    { id: 'dronningens-naetter', lang: 'da', titel: 'Dronningens nætter', epoke: 'København 1770–72', hede: [5, 5], farve: '#7a2f45',
      tone: 'Lummer, farlig, hofintrige',
      beskrivelse: 'Da Struensee afskaffer censuren i 1770, oversvømmes København af frække skrifter, og ved hoffet lever man, som skrifterne beskriver. Kammerjomfru Sophie Leth ser alt og tager selv for sig, mens magten vakler.',
      noegleord: ['1700tal', 'hoffet', 'spaending', 'mand-kvinde', 'flere'],
      omslag: {"commons": "Carolina Matilde by Peder Als.jpg", "fokusY": 0, "forskyd": 0.2},
      boeger: [{ nr: 1, titel: 'Censuren falder', kilde: 'serier/dronningens-naetter/bog1.md' }], antalBoeger: 5 },
    { id: 'jazz-paa-wivel', lang: 'da', titel: 'Jazz på Wivel', epoke: 'København 1923–29', hede: [4, 4], farve: '#8a5a1f',
      tone: 'Festlig, frisindet, bittersød',
      beskrivelse: 'En pianist, en sekretær med kortklippet hår og en nyrig grossererarving deler en lejlighed og hinanden i jazzens første år i København.',
      noegleord: ['1900tal', 'storby', 'flere', 'humor'],
      omslag: {"commons": "Restaurant Wivel (1928).png"},
      boeger: [{ nr: 1, titel: 'Første tone', kilde: 'serier/jazz-paa-wivel/bog1.md' }], antalBoeger: 4 },
    { id: 'skagenlys', lang: 'da', titel: 'Skagenlys', epoke: 'Skagen 1883–99', hede: [3, 4], farve: '#2f6b8a',
      tone: 'Lys, sanselig, kunstnerisk',
      beskrivelse: 'To malerinder mødes på Brøndums Hotel i 1883, da kvinder endnu ikke måtte gå på Kunstakademiet. Mellem staffelier, strand og sommernætter bliver de elskende.',
      noegleord: ['1800tal', 'kyst', 'kunst', 'kvinde-kvinde'],
      omslag: {"commons": "Krøyer Sommeraften Skagen Sønderstrand.jpg"},
      boeger: [{ nr: 1, titel: 'Brøndums gæster', kilde: 'serier/skagenlys/bog1.md' }], antalBoeger: 5 },
    { id: 'natlampen', lang: 'da', titel: 'Natlampen', epoke: 'København 1906–33', hede: [3, 3], farve: '#3b3a5a',
      tone: 'Spændt, varm, modig',
      beskrivelse: 'Bogholderen Aksel og skuespilleren Emil har et hemmeligt forhold, da "den store sædelighedssag" bryder ud i 1906. Serien følger dem frem til straffeloven af 1930.',
      noegleord: ['1900tal', 'storby', 'spaending', 'mand-mand'],
      omslag: {"commons": "Fischer Paul (Danish) 1860 to 1934 A Street Scene In Winter, Copenhagen SND 1901.jpg"},
      boeger: [{ nr: 1, titel: 'Efteråret 1906', kilde: 'serier/natlampen/bog1.md' }], antalBoeger: 5 },
    { id: 'breve-fra-skansen', lang: 'da', titel: 'Breve fra skansen', epoke: 'Sønderjylland 1864', hede: [1, 2], farve: '#5a4a3a',
      tone: 'Stille, inderlig, krig i baggrunden',
      beskrivelse: 'Diakonissen Karen og menig Niels skriver sammen, fordi han ikke selv kan skrive. Kærligheden vokser først, når tilliden er fuldt opbygget.',
      noegleord: ['1800tal', 'krig', 'langsom'],
      omslag: {"commons": "Skanserne ved Dybbøl 1864 by Jens Petersen.jpg"},
      boeger: [{ nr: 1, titel: 'Dannevirke', kilde: 'serier/breve-fra-skansen/bog1.md' }], antalBoeger: 5 },
    { id: 'froeknerne-paa-valloe', lang: 'da', titel: 'Frøknerne på Vallø', epoke: 'Vallø Stift 1738–70', hede: [0, 1], farve: '#4f6b2f',
      tone: 'Hyggelig krimi, skarp humor',
      beskrivelse: 'To stiftsdamer, som aldrig har villet giftes, løser mysterier på slottet og bygger et livslangt partnerskab. Venskabet er hovedsagen.',
      noegleord: ['1700tal', 'krimi', 'hyggelig', 'humor', 'venskab', 'ingen-romantik'],
      omslag: {"commons": "Valløe (1839).jpg"},
      boeger: [{ nr: 1, titel: 'Den første vinter', kilde: 'serier/froeknerne-paa-valloe/bog1.md' }], antalBoeger: 4 },
    { id: 'isens-folk', lang: 'da', titel: 'Isens folk', epoke: 'Nordøstgrønland 1906–08', hede: [0, 0], farve: '#3b5b7a',
      tone: 'Barsk, kammeratlig, rørende',
      beskrivelse: 'Danmark-ekspeditionen sejler i 1906 for at kortlægge Nordøstgrønland. Assistenten Ejnar Holm har aldrig passet ind derhjemme, men i isen finder han et fællesskab bygget på arbejde, humor og tillid.',
      noegleord: ['1900tal', 'polar', 'eventyr', 'venskab', 'ingen-romantik'],
      omslag: {"url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Achton_Friis_-_Ekspeditionsskibet_Danmark_liggende_for_anker_ved_Danmarkshavn%2C_Gr%C3%B8nland_-_1907.png/960px-Achton_Friis_-_Ekspeditionsskibet_Danmark_liggende_for_anker_ved_Danmarkshavn%2C_Gr%C3%B8nland_-_1907.png"},
      boeger: [{ nr: 1, titel: 'Afrejsen', kilde: 'serier/isens-folk/bog1.md' }], antalBoeger: 6 },
  ];

  const SERIER = PLAY ? ALLE_SERIER.filter(s => s.hede[1] <= MAKS_HEDE) : ALLE_SERIER;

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
    const maks = Math.min(MAKS_HEDE, voksen ? maksHede : Math.min(maksHede, VOKSEN_FRA - 1));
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

  const api = { UDKAST, GRUPPER, NOEGLEORD, HEDE, HEDE_EN, VOKSEN_FRA, PLAY, MAKS_HEDE, SERIER, KLASSIKERE, point, passerHede, anbefal, ordNavn, hedeNavn, hedeTekst, paaSprog };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MonaKatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
