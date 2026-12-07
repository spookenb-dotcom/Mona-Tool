// Mona Tool – katalog over serier, præference-ord og frie klassikere.
// SERIERNE ER EKSEMPLER: udskift dem med de rigtige novelleserier (titel, beskrivelse, nøgleord, bøger).
// Nøgleordene skal være id'er fra NOEGLEORD, så anbefalingerne kan matche dem.
(function (root) {
  'use strict';
  const EKSEMPEL = true; // sæt til false når de rigtige serier er lagt ind

  const NOEGLEORD = [
    { id: 'vikingetid', navn: 'Vikingetid' },
    { id: 'middelalder', navn: 'Middelalder' },
    { id: 'renaessance', navn: 'Renæssance og enevælde' },
    { id: '1800tal', navn: '1800-tallet' },
    { id: '1900tal', navn: '1900-tallet' },
    { id: 'krig', navn: 'Krig og besættelse' },
    { id: 'kaerlighed', navn: 'Kærlighed' },
    { id: 'kongehus', navn: 'Konger og hof' },
    { id: 'krimi', navn: 'Krimi og mysterier' },
    { id: 'soefart', navn: 'Søfart og eventyr' },
    { id: 'overtro', navn: 'Hekse og overtro' },
    { id: 'bondeliv', navn: 'Landliv' },
    { id: 'byliv', navn: 'Byliv og købstæder' },
    { id: 'familie', navn: 'Familiesaga' },
    { id: 'kvinder', navn: 'Stærke kvinder' },
    { id: 'spaending', navn: 'Spænding' },
  ];

  const SERIER = [
    { id: 'nordens-vinter', titel: 'Nordens vinter', farve: '#3b5b7a',
      beskrivelse: 'Noveller om en familie af handelsfolk i vikingetidens Ribe.',
      noegleord: ['vikingetid', 'soefart', 'familie', 'spaending'],
      boeger: ['Isen ved Ribe', 'Sølv fra øst', 'Sejl mod Hedeby'] },
    { id: 'klosterets-hemmelighed', titel: 'Klosterets hemmelighed', farve: '#6b4a2f',
      beskrivelse: 'En ung nonne opklarer mystiske dødsfald i et jysk kloster omkring år 1350.',
      noegleord: ['middelalder', 'krimi', 'overtro', 'kvinder'],
      boeger: ['Den sorte død', 'Urtehaven', 'Abbedissens brev'] },
    { id: 'hoffets-skygger', titel: 'Hoffets skygger', farve: '#7a2f45',
      beskrivelse: 'Intriger og forbudt kærlighed ved Christian 4.s hof.',
      noegleord: ['renaessance', 'kongehus', 'kaerlighed', 'spaending'],
      boeger: ['Kongens tårn', 'Maskeballet', 'Brevet fra Rosenborg'] },
    { id: 'gaarden-ved-aaen', titel: 'Gården ved åen', farve: '#4f6b2f',
      beskrivelse: 'Fire generationer på en fynsk gård fra stavnsbåndet til andelsbevægelsen.',
      noegleord: ['1800tal', 'bondeliv', 'familie', 'kvinder'],
      boeger: ['Stavnsbåndet', 'Høstgilde', 'Mejeriet'] },
    { id: 'byen-i-moerket', titel: 'Byen i mørket', farve: '#2f3a4f',
      beskrivelse: 'København under besættelsen, set fra en sporvognskonduktørs liv.',
      noegleord: ['1900tal', 'krig', 'byliv', 'spaending'],
      boeger: ['Mørklægning', 'Budet', 'Befrielsesnatten'] },
  ];

  // Ophavsretsfrie danske klassikere (forfatteren død for over 70 år siden), som må scannes og læses frit.
  const KLASSIKERE = [
    { titel: 'Valdemar Seier', forfatter: 'B.S. Ingemann', noegleord: ['middelalder', 'kongehus', 'spaending'] },
    { titel: 'Erik Menveds Barndom', forfatter: 'B.S. Ingemann', noegleord: ['middelalder', 'kongehus', 'familie'] },
    { titel: 'En Landsbydegns Dagbog', forfatter: 'Steen Steensen Blicher', noegleord: ['renaessance', 'kaerlighed', 'bondeliv'] },
    { titel: 'Præsten i Vejlbye', forfatter: 'Steen Steensen Blicher', noegleord: ['renaessance', 'krimi', 'bondeliv'] },
    { titel: 'Fru Marie Grubbe', forfatter: 'J.P. Jacobsen', noegleord: ['renaessance', 'kvinder', 'kaerlighed', 'kongehus'] },
    { titel: 'Ved Vejen', forfatter: 'Herman Bang', noegleord: ['1800tal', 'kaerlighed', 'kvinder', 'bondeliv'] },
    { titel: 'Eventyr og Historier', forfatter: 'H.C. Andersen', noegleord: ['1800tal', 'overtro', 'byliv'] },
    { titel: 'Peder Paars', forfatter: 'Ludvig Holberg', noegleord: ['renaessance', 'soefart', 'spaending'] },
  ];

  // Point = antal fælles nøgleord. Ved lige point bevares katalogets rækkefølge.
  function point(emne, praef) {
    const p = new Set(praef || []);
    return (emne.noegleord || []).filter(k => p.has(k)).length;
  }
  function anbefal(liste, praef, udelad) {
    const ud = new Set(udelad || []);
    return liste
      .map((e, i) => ({ e, i, p: point(e, praef) }))
      .filter(x => !ud.has(x.e.id || x.e.titel))
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .map(x => Object.assign({ point: x.p }, x.e));
  }
  function ordNavn(id) { const k = NOEGLEORD.find(k => k.id === id); return k ? k.navn : id; }

  const api = { EKSEMPEL, NOEGLEORD, SERIER, KLASSIKERE, point, anbefal, ordNavn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MonaKatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
