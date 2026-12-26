# FeedBackSchack

[Try it!](https://christernilsson.github.io/2026/177-FeedbackSchack/index.html)

## Idé

Man spelar ett parti schack mellan två människor.
Efter varje drag ser man dragets styrka, och kan då ångra draget.

Partiet spelas bäst mellan två spelare på en gemensam iPad i porträttläge.
På iPad kan du vrida skärmen mellan stående och liggande läge.
Appens vyer ligger still när du sveper eller nyper. Långa listor,
inställningar och PGN-text kan rullas inom sina egna fält.

På iPad:
  1. Öppna sidan i Safari
  2. Välj **Dela** (Nordost: kvadrat med uppåtpil)
  3. **Visa mer**
  4. **Lägg till på hemskärmen**
  5. Slå på **Öppna som webbapp** om alternativet visas. 
  6. **Lägg till** på hemskärmen.
  7. Klicka på ikonen för att starta FBS utan flikar och adressfält.
[Apples iPad-guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)

## Indata

* Spelarnas namn
* Ångergräns
* Startställning
* Betänketid
* Domarens sökgräns

## Utdata

* Senaste dragets CPL (Centi Pawn Loss) eller mattbedömning.
* PGN
* Länk till Lichess

## Inställningar

Ett nytt parti startar automatiskt när du öppnar eller laddar om sidan.
Standardpartiet startar i klassisk ställning med vit vid draget.
Första gången spelar två människor på ett bräde med 15+10 och 1M noder.
Webbläsaren sparar spelartyp, namn och Elo för båda färgerna samt
ångergräns, grundtid, tillägg och sökgränser i localStorage.
Varje nytt parti börjar med nytt ångersaldo och nya klockor.
Vid omladdning används alltid klassisk startställning.
Tryck på mittknappen för att öppna Inställningar och pausa klockan.
Tryck på **⇅** för att byta plats på vit och svart. Spelartyp, namn och
Elo följer med. Klockorna och draghistoriken ligger kvar på respektive färg.
Välj **Parti** för att se draglistan, ladda ned PGN eller analysera på Lichess.
Välj **Partier** för att öppna arkivet.
Namn, Elo, spelartyp, sökgräns, ångergräns och betänketid gäller direkt
i pågående parti. Stäng med **×** för att fortsätta. Redan använd tid
dras av även när du ändrar betänketiden. Om du ändrar sökgränsen
analyseras ett ännu inte godkänt drag på nytt när du fortsätter.
En ändrad startställning används när du väljer **Starta nytt parti**.

### Öva på dragbedömningar

Välj **FEN** under **Startställning** och tryck på **Starta nytt parti**.
Svart är vid draget i den förifyllda övningsställningen `6k1/5ppp/8/R4q2/4Q3/5P2/3r2PP/6K1 b - - 0 1`.

[Öppna dragträdet som PGN](ovning.pgn). Värdena nedan är provspelade
med Stockfish 17.1 Lite vid **10k noder**. Andra sökgränser kan ge andra
värden. Välj **Starta nytt parti** för varje ny gren. Q är dam och R är torn.

```text
1... Qh3  281
     ├─ 2. Qe8#   0
     ├─ 2. Ra8+   M+2   2... Qc8  3. Rxc8+ Rd8  4. Rxd8#
     ├─ 2. gxh3   M!
     ├─ 2. Qg6    M?    2... fxg6  M=
     └─ 2. Ra1    M??   (Svart M!!)  2... Qxg2#  0
1... Qxe4  0    2. fxe4  0    2... Rd8  13
1... Qc8  178
     ├─ 2. Ra1  31
     └─ 2. h3   63
1... h5   277   2. Ra8+  0    2... Qc8  M-3
```

Efter **1... Qh3** kan vit sätta matt direkt. **2. Ra1** ger i stället
svart matt i ett. I draglistan visar samma rad **M??** för vit och
**Svart M!!** för svart. Svarts eget mattdrag får **0**.

### Spela mot datorn

Välj **Stockfish** för vit eller svart. Namnet visar version och sökgräns,
exempelvis **Stockfish 17.1 1k**, **Stockfish 17.1 1s** eller **Stockfish 17.1 20**.
Elo-fältet är tomt. När du väljer **Människa** igen kommer
spelarens namn och Elo tillbaka, även efter att sidan laddats om.
Du kan också skriva **SF** eller **Stockfish** som namn för vit eller svart.
Stora och små bokstäver fungerar lika bra. Ange datorn på båda
sidor för att se den spela mot sig själv.

Stockfish använder sin egen klocka och samma gräns för noder, tid eller
sökdjup som domaren. Datorns bästa drag godkänns direkt och får 0 CPL
eftersom samma sökning används för bedömningen. Datorn ångrar aldrig.
Mot datorn anger ångergränsen därför hur många gånger du kan ångra under hela partiet.

Med ett bräde ser du alltid dina egna pjäser nedtill. Vid dator mot
dator är vit nedtill. Öppna inställningarna för att pausa spelet.

### Gemensamt bräde

När motståndaren har gjort sitt drag lyser skärmen till en gång.
Om du har valt minskad rörelse i systemet visas en ljus ram i stället.

När två människor spelar visas svarts klocka upptill och vits nedtill.
Båda klockorna och dragbedömningarna är vända mot den aktiva spelaren.

### Ångergräns

Ångergränsen anger hur stor skillnaden i antalet ångrade drag får vara.
Mittknappen visar det aktuella ångersaldot.

* **0** stänger av ångermöjlighet. Dragbedömningen visas fortfarande.
* **1** (standard) tillåter en ångring mer än motståndaren.
* **2 till 10** tillåter motsvarande antal ångringar mer än motståndaren.

### Startställning

* **Klassisk** ger klassiskt schack.
* **FEN** ger en valfri ställning. Klistra in FEN-strängen direkt i fältet **Startställning**.
* **960 nr** låter dig ange ett nummer från 0 till 959 enligt Scharnagls
  numrering. 518 ger den klassiska uppställningen.
* **960 slump** lottar en FischerRandom-ställning från 0 till 959 vid varje partistart.

I FischerRandom gör du rockad genom att välja
kungen och sedan det egna tornet. PGN sparar startställningen som FEN och
dess nummer i taggen `Chess960Position`. Vid slumpval sparas det lottade numret (0–959).

### Betänketid

* Minuter anger bastiden
* Sekunder anger inkrementet

### Domarens sökgräns

Här anger man hur mycket energi programmet ska lägga på att utvärdera ett drag.
Ange ett av följande alternativ
* Noder (default 1.000.000 drag)
* Tid (default 1 sekund)
* Sökdjup (default 20)

### Stockfish i webbläsarens konsol

Öppna konsolen och fäll ut grupperna för Stockfish. **Ställning och NNUE**
visar brädet, FEN, positionsnyckeln, schackgivande pjäser och motorns
statiska utvärdering när den finns. **Sökning** innehåller alla UCI-rader
för varje djup och variant, inklusive huvudvariant, poäng, nodantal, tid,
hashbeläggning och bästa drag. `wdl` anger vinst, remi och förlust per
tusen partier för den sida som är vid draget.

### PGN
Visar partiets PGN

### Lichess
Knappen **Lichess** skickar hela partiets PGN med spelarnamn till
Lichess analysbräde i en ny flik. Vid uppspelning öppnas partiet vid
det valda draget. För ångrade drag skickas dragföljden fram till och
med försöket. Om länken blir för lång visas hela PGN-texten för kopiering.

## Användning

### Spel

1. Flytta genom att klicka på startruta och slutruta
2. Nu analyseras draget
3. Läs av dragets värde till vänster om inställningsknappen. På raden under visas ditt namn, din klocka och ditt Elo-tal.
4. Draget godkänns automatiskt om du saknar ångerrätt eller om draget är perfekt (blå **0**).
5. Annars trycker du på den gröna till-rutan för att godkänna eller på den röda från-rutan för att ångra.

Mittknappen visar ångersaldot med vita cirklar till vänster, en neutral
grå cirkel i mitten och svarta cirklar till höger. En gul ring visar
aktuellt saldo. Den börjar i mitten. När vit ångrar flyttas ringen ett
steg åt höger mot svart. När svart ångrar flyttas den åt vänster mot vit.

En spelare kan ångra så länge det nya värdet ligger inom det valda intervallet.

Spelarna sitter vid varsin kortsida av iPaden.
Klockan går under analysen och tills draget godkänns eller ångras.
Använd tid dras även om draget ångras.
Båda klockorna börjar med grundtiden plus det första tidstillägget.
Vid 15+10 visar de alltså 15:10. När ett drag godkänns får spelaren
tidstillägget för sitt nästa drag.

När det blir din tur är ditt bedömningsfält tomt tills du gör ett drag.
Efter analysen visas dragets värde. När du godkänner draget står värdet
kvar i kursiv stil med samma färg tills det blir din tur igen. Om du ångrar
draget blir fältet tomt igen.

CPL visas i hela centibönder så länge partiets utvärderingsserie saknar matt.
Drag som har samma värde som bästa draget visas alltid som blå **0**,
även vid lika mattavstånd och efter en tidigare mattsekvens.
För övriga drag i en mattsekvens visas förändringen jämfört med den
första utvärderingen i sekvensen. Exempel: `M2`, `M4`, `M7` visas som `0`,
`M+2`, `M+5`. När motorn sedan ger centibönder visas `M!` om spelaren
som drog har fördel, `M=` vid exakt 0 centibönder och `M?` vid underläge.
Symbolerna beskriver ställningen efter draget, inte dragets kvalitet.
När ett drag vänder en egen forcerad matt till en forcerad matt för
motståndaren visar draglistan `M??` för spelaren och `M!!` för motståndaren.
Mattavståndet visar en kumulativ
utveckling från referensen, inte CPL för det enskilda draget. Partier utan
mattsekvens fortsätter visa CPL-differensen som vanligt.

CPL visas med samma färgskala under spel, vid uppspelning och i tabellen
över ångrade drag.

| CPL | Färg |
|---:|---|
| 0 | Blå, extra fet |
| 1–29 | Grön |
| 30–59 | Gul |
| 60–99 | Orange |
| 100 eller mer | Röd |

Panelen, draglistan och arkivet visar hela CPL-värdet utan tak.
Draglistan visar CPL eller mattbedömning för varje godkänt drag. Om Stockfish föredrog
ett annat drag visas det i grått inom parentes på samma rad. Ångrade drag sparas separat.

## Resultat

Vid uppgivning eller överenskommen remi öppnar du **Inställningar** och
väljer **0-1** (svart vann), **remi** eller **1-0** (vit vann).
Det tomma valet i rullistan motsvarar `*` för ett pågående eller avbrutet parti.
När du bekräftar avslutas partiet och klockorna stannar. Bara godkända
drag räknas. Spelet registrerar fortfarande matt, regelremi och tidsförlust
automatiskt.

Under **Partier** kan du ändra resultatet direkt i tabellen. Om du väljer
ett slutresultat för det pågående partiet avslutas det även här.
Att återställa ett avslutat parti till `*` markerar det som avbrutet
utan att starta om klockorna. I JSON och PGN skrivs remi som `1/2-1/2`.

## Sparade partier

Fyll gärna i namn och Elo innan du startar. Vid varje godkännande, ångring
och partislut sparas partiet i webbläsarens localStorage. Pågående och
avbrutna partier har resultatet `*`. Arkivet är till för uppspelning.

Öppna **Inställningar → Partier**. Klicka på en rubrik för att sortera
eller på en rad för att spela igenom partiet. **←** och **→** går ett
halvdrag i taget. **Home** och **End** går till början och slutet.
**Esc** går tillbaka till listan. **Ta bort** kräver bekräftelse.
I liggande läge ligger draglistan till höger om brädet. Under brädet
finns **Lichess** och **PGN** på första raden och **←** och **→** på nästa.
I stående läge ligger draglistan längst ned.
Det aktuella halvdraget är markerat. Klicka på ett drag i listan för
att hoppa dit. Färgerna visar CPL och parentesen visar domarens förslag.
Om du tar bort det pågående partiet upphör sparandet för det partiet.

Öppna partiet och välj **Ångrade drag** under spelarnamnen för att se alla ångrade försök.
Tabellen visar dragnummer, spelarfärg, ångrat drag, bästa drag och förlust
i centibönder (CPL) eller mattbedömning. Klicka på en rad för att se ställningen efter
försöket. **←** och **→** bläddrar mellan försöken. **Esc** tar dig
först tillbaka till historiken, sedan till partiet och sist till partilistan.

**PGN** sparar hela huvudvarianten med utvärderingar som kommentarer.

**Exportera JSON** säkerhetskopierar alla partier inklusive ångrade försök.
Gör detta innan du rensar webbplatsdata eller byter webbläsare.
**Importera JSON** lägger till partier och hoppar över dubbletter med
samma starttid. Det lokala partiet behålls.

## Kör lokalt

Kör `node serve.mjs` från projektmappen och öppna <http://127.0.0.1:8080>.
Spelet körs i moderna webbläsare med WebAssembly. Motorn och schackreglerna
ligger i projektet, så själva partiet kan spelas utan internet.

**Ladda ned PGN** sparar hela partiet, även från en egen FEN.

[Stockfish.js 17.1.0 (källkod, GPLv3)](https://github.com/nmrugg/stockfish.js/tree/v17.1.0)
och [chess.js 1.4.0 (BSD-2-Clause)](https://github.com/jhlywa/chess.js/tree/v1.4.0)
levereras med sina licenser i `vendor/`.

Brädet använder [Lichess Brown](https://github.com/lichess-org/lila/blob/master/public/images/board/brown.png)
(AGPLv3+) och [Maestro-pjäserna](https://github.com/lichess-org/lila/tree/master/public/piece/maestro)
av sadsnake1 (CC BY-NC-SA 4.0). Licenserna finns i `vendor/`.
