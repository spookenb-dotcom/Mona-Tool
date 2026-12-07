# Sådan installeres Mona Tool på en Android-mobil

1. Send filen **MonaTool-1.2.apk** til mobilen (mail, Messenger, Google Drev eller USB-kabel).
2. Tryk på filen på mobilen (fx i mailen eller i appen *Filer* under *Overførsler*).
3. Første gang spørger mobilen, om den må installere apps fra den app, du åbnede filen med (fx Gmail eller Filer). Tryk **Indstillinger**, slå **Tillad fra denne kilde** til, og gå tilbage.
4. Tryk **Installer**. Hvis Google Play Protect advarer om en ukendt app, så tryk **Flere detaljer › Installer alligevel**.
5. Åbn **Mona Tool** fra startskærmen. Tillad kameraet, når appen spørger.

Appen kræver Android 7 eller nyere og internet første gang (for at hente tekstgenkendelsen). E-bøger og tekstfiler gemmes i *Overførsler › Mona Tool*, og du kan sende dem videre med knappen **Del / send**.

Appen viser den samme scanner som https://spookenb-dotcom.github.io/Mona-Tool/, så rettelser på hjemmesiden kommer automatisk med i appen.

Til senere opdateringer skal den samme nøgle (mappen `noegle`) bruges, ellers kan den nye version ikke installeres oven på den gamle. Del ikke nøglen.

## Opdatering fra en ældre version

Har du allerede Mona Tool 1.0 eller 1.1 på mobilen, så installer bare 1.2 på samme måde. Den lægger sig oven på den gamle, og dine sider bliver liggende.

1.2 kan også lave lydbog på telefonen med telefonens egen stemme (knappen *Lav lydbog*). `MonaTool-1.1.apk` ligger her stadig, så gamle links virker.

## Hvis tekstgenkendelsen ikke virker

Tekstgenkendelsen kræver en nogenlunde ny udgave af **Android System WebView**. Er telefonens for gammel, viser appen en besked med en knap til Google Play. Opdater **Android System WebView** (og **Google Chrome**, hvis den findes) og start appen igen.
