// Mona Tool – lille dansk ordliste til at rette typiske OCR-fejl (æ/ø/å, l/1, rn/m …).
// Bogens egne sikkert genkendte ord lægges oveni, så navne og sjældne ord også hjælper.
// Listen er skrevet til Mona Tool og må frit bruges.
(function (root) {
  'use strict';
  const words = `
af alle allerede alligevel altid alt andre anden andet ansigt arbejde at bag bare barn barnet begge begyndte
ben bedre bedste behøver bil billede blev blevet blive bliver blod blå blåt blød blødt bløde bog bogen bord bordet
bort bror bryst brug bruge bruger by byen både båd båden bådene bånd båndet bær bære bærer bøger bøn børn børnene
da dag dage dagen dagene dansk de dem den denne dengang der deres derfor derhen derind derned derop derude dét det
dette dig dog dreng drengen du død døde døden dør døren døre døgn efter efterhånden egen eget egentlig ej eller
ellers en end endnu ene eneste engang ens er et ét fandt far faren farvel fat fem fest fik fin fine fire fisk flere
flyttede folk for foran fordi forbi forstod forstå fortalte fortælle fra fremme frem fri fru fryse fuld fulgte
fyldt fædre fælles færdig få fået får fælde født føde føle følelse følte føltes følge før første først gade gaden
gammel gamle gang gange gav gennem gerne gid gik give glad glade glemt glemte glæde glædede god gode godt gør
gøre gjorde gjort grund græd græs græsset grå grøn grønne grønt gud gå går gået gæst gæster haft halv han hans har
havde have haven hed hedder hel hele heller helt hen hende hendes henne her herre hilste himlen hjem hjemme
hjerte hjælp hjælpe holde holdt hos hoved hovedet hun hund hunden hurtigt hus huset husene hvad hvem hver hvert
hvid hvide hvidt hvis hvor hvordan hvorfor hånd hånden hænder hænge høj højt høre hørte hav havet i igen ikke
ind inde indtil inden ingen intet is isen ja jeg jo jord jorden juli juni jul kaffe kan kalder kaldte kendte
kendt kiggede klar klare klokken knap kom komme kommer kone konen kongen kop koppen kort kroppen kunne kunde
kvinde kvinden kær kære kærlighed køkken køkkenet kører køre kørte køligt køn lagde lang lange langs langsomt
langt le lige lidt ligesom ligge ligger lille lige lod lukke lukkede lund lyd lyde lydene lys lyset lyst lytte
lyttede lå læge længe længere lære lærte læse læste løb løbe løber løfte løftede løs løsnede mad man mand manden
mange med meget mellem men mens mere mest mig mod modtog mor moren mormor morgen morgenen mulig mund
mød møde mødte måde måder måned måske må måtte mørk mørke mørkt nat natten ned nede nej netop ni nok nogen noget
nogle nord nu ny nye nyt nå når nær næste næsten nød nøgle nøjagtig og også om omkring op oppe os over ovre
pige pigen plads pludselig på penge rart regn rejse rejste ren rent ret rigtig rigtigt rolig rundt rød røde rødt
råbte sad sagde sagt samme sammen sand sandet sat se seks selv selvfølgelig sende sendte ser set sidde sidder side
siden sidste sig sige siger sikker sin sine sit sjov skal skib skov skoven skrev skrevet skrive skulle skuffe
skæg slet slog slut små snart sol solen som sommer sommeren sove spise spurgte spørge spørgsmål stadig sted stedet
stille stod stor store stort stue stuen stå står stået støv sæbe sætte søster søn søndag sø søen sørge så sådan
således tag tage taget tak takkede tale talte tanke tid tiden til tilbage time timer ting tit to tog tre tro
troede træ træer træet træt tung tur tusind tæppe tæpper tænke tænkte tæt tør tøj tårer uden ude udenfor under
undskyld ung unge ved vej vejen vel vende vendte venner ventede vi vidste vil ville vindue vinduet vinduer vinter
vist vor vores vågen vågnede vår vær være været værelse værelset væk væg væggen vækst øje øjne øjnene øje
øjeblik ønske ønskede ør øre ørerne ø øen øer øst øverst åben åbne åbnede år årene året ånd ånde ærlig æble
æbler æg ældre ære ærme ændre ændrede endelig æsken ærgerlig ærinde vædde væddemål
hånd håb håbe håbede håret hår hård hårdt hårde gås gåsen bål blæse blæste brænde brændte bræt
dør døre døv drøm drømme drømte flød fløj frø frøken gøg gøre høne høst høste kød køb købe købte køre
løg løv møbler mødt nøgen nøgle prøve prøvede prøv rød røg røre rørte sød søde søster sørgede trøst
tørre tørt tøve øde ødelagt øl ønske øvrige øjeblikkelig
bær bæk dæk dække dækket fædrene græs græde hæk hæl hær hætte jæger kæde kæmpe kælder kæp læbe læber
læne lænede mælk mærke mærkede nævne nævnte pæn pæne pænt rædsel sæd sænke sæson sæt træde trådte
træffe trække trak væv væbne vægt værk væsen ægte ægtemand ærgre
år årstid århundrede båre fårene fåret gård gården hår låge lån låne låner låst måne månen nåede påske
råd råde sårede tårn tårnet våben vågne vådt våd åre ål ånden åndede så
`;
  const set = new Set(words.split(/\s+/).filter(Boolean));
  const api = { words: set };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MonaOrd = api;
})(typeof self !== 'undefined' ? self : this);
