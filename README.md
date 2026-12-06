# Chop Chop

Gioco della serie "Videogiochi della mia infanzia". Arcade di tagli a tempo (90 s): la frutta vola su dal banco del
mercato, tu la tagli col dito o col mouse. Tre o più frutti in un solo fendente fanno combo con bonus crescente (dalla
quarta, rallentatore). Power-up: gelo, abbondanza, punti doppi. Si sommano: prenderne uno mentre un altro è attivo
allunga quelli che finirebbero prima fino alla fine del nuovo (e così via); un frutto su quattro tra quelli con
power-up ne porta due insieme, e in circa una partita su cento arriva il **tris** (tutti e tre, finiscono insieme). Prima bomba: campo spazzato, combo persa, −10;
seconda bomba: fine partita. A fine partita la **macedonia** (`src/coppa.ts`): i pezzi di quello che hai tagliato
cadono in una coppa di vetro, più punti più alta la montagna (piena a 350), in cima i tre frutti tagliati di più; poi la
coppa sale e arriva il pannello (un tocco salta l'animazione). Due **sfide segrete** (salvate in `cc-sfide`, sul titolo
"Sfide segrete N/2"): "MA LI VUOI QUEI KIWI?" (arrivi alla fine del tempo senza tagliare un kiwi, ne passano almeno 4,
almeno 30 tagli; il kiwi resta fuori accanto alla coppa) e "I'M THE ONLY FLAVOR NOW" (almeno 12 banane e nient'altro).
`?prova` è l'allenamento (file da 3 a 10 frutti, niente tempo né bombe; i power-up a turno: singoli, coppie, tris).
iPhone: lo swipe dal bordo che in Safari torna indietro è bloccato (touchstart annullato vicino ai bordi) e in partita
una voce di cronologia in più fa da paracadute (se il gesto passa, si resta sulla pagina e la partita continua).

Three.js. Frutta fatta nel codice (`src/fruits.ts`: forme deformate, bucce e polpe disegnate su canvas, materiali
fisici con cera / velluto / rilievo). Il taglio è vero: ogni metà è il modello intero tagliato da un piano di clipping
che la segue, l'interno è il retro delle facce in colore polpa più un disco di polpa disegnato. Banco del mercato di
sera in `src/scene.ts`, bloom + vignetta in post-processing, tarantella ed effetti generati con Web Audio
(`src/audio.ts`), classifica condivisa della serie (`src/scores.ts`, GAME = chop-chop).

```sh
bun run build   # dist/
bun run dev     # build + http://localhost:5186
bun run check   # typecheck
```

Comandi: trascina col mouse premuto o col dito. M audio, P pausa, Spazio riprova.
Debug (riprese e screenshot, nessun effetto senza parametri):
- `?bot` gioca da solo, `?bot&boom` taglia anche le bombe.
- `?bot=combo`: ogni onda è una fila lunga lanciata insieme (`&fila=N` frutti, 10 di default, 3-12; fila dritta e
  ventaglio a turno, niente bombe casuali) e il bot la taglia tutta con un fendente solo appena passa l'apice.
- `?bomba=2,4`: una bomba lanciata al secondo 2 e una al secondo 4 di partita (secondi di gioco dal via, il gelo non
  li rallenta). Col bot normale la bomba viene schivata, con `&boom` tagliata. Si combina con gli altri parametri.
- `?power=gelo|abbondanza|doppio` parte con quel power-up dopo 2 s; più di uno con la virgola (`?power=gelo,doppio`).
- `?tripla`: il primo power-up della partita (presto, dopo 3 s) è il tris.
- `?durata=N`: partita da N secondi. `?bot&nokiwi` / `?bot&banane`: il bot gioca le due sfide segrete.
- `?coppa=N` (`&sfida=kiwi,banane`): niente partita, subito la macedonia di una partita finta a N punti.
