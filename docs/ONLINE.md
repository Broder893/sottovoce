# Mettere online i siti

Ogni sito diventa un Cloudflare Worker con il proprio indirizzo HTTPS. Le farmacie hanno anche un piccolo server con memoria (Durable Object) per chiave e prenotazioni. Il codice sorgente resta con gli indirizzi locali: `npm run online` ne fa una copia in `dist/` con quelli pubblici.

## Una volta sola
1. Crea un account gratuito su https://dash.cloudflare.com.
2. In **Workers & Pages** guarda il nome del tuo sottodominio `workers.dev`: è pubblico e compare in ogni indirizzo. Il nostro è `zen-shared-tree`. Non cambiarlo dopo la pubblicazione: cambierebbero gli indirizzi di tutti i Worker dell'account.
3. Scrivi quel nome in `sites.json`, alla voce `"account"`: solo il nome, senza `.workers.dev`.
4. Nel terminale, dalla cartella del progetto: `npx wrangler login`. Si apre il browser: accetta. Nessuna chiave va copiata nel progetto.

Gli indirizzi, online dal 23 dicembre 2026:
- https://sottovoce.zen-shared-tree.workers.dev
- https://harbour-street-pharmacy.zen-shared-tree.workers.dev
- https://old-mill-chemist.zen-shared-tree.workers.dev
- https://lantern-pharmacy.zen-shared-tree.workers.dev

## Ogni volta
```shell
npm run build
npm run online                  # prepara dist/ e la controlla, non pubblica
npm run online -- --deploy      # pubblica: prima le farmacie, poi Sottovoce
npm run check -- --online       # il controllo dei giudici sugli indirizzi pubblici
```

`npm run online -- --try` serve gli stessi file con il motore di Cloudflare sul tuo computer, senza account, su http://127.0.0.1:8080. Ferma prima `npm run dev`.

Wrangler è lo strumento ufficiale di Cloudflare. `npx` lo scarica quando serve; non è una dipendenza del progetto. Se propone di installare altri strumenti, puoi ignorarlo.

## Dopo la prima pubblicazione
- [x] `npm run check -- --online` passa, senza più l'avviso HTTPS. Subito dopo una pubblicazione qualche file può rispondere 404 per poco: se il controllo fallisce così, aspetta un paio di minuti e ripetilo.
- [x] Una ricerca e una prenotazione vere dal computer. I modelli gratuiti di OpenRouter cambiano di ora in ora: il 23 dicembre `google/gemma-4-31b-it:free`, scelto dal pulsante "Connect with OpenRouter", dava HTTP 429 e `nvidia/nemotron-3-ultra-550b-a55b:free` superava i 90 s; `nvidia/nemotron-3.5-lightning:free` ha funzionato.
- [ ] Le stesse prove dal telefono.
- I modelli gratuiti di OpenRouter hanno una quota al giorno per tutto l'account: il 23 dicembre è finita dopo circa 50 richieste ("free-models-per-day"). Una ricerca nelle tre farmacie ne usa 13, una prenotazione 7. Il giorno del video tieni la quota per le riprese.
- Dopo una pubblicazione, chi ha già aperto un sito può usare il codice vecchio per 10 minuti: ricarica la pagina o aspetta. Su una rete molto lenta il controllo dei giudici può fallire al punto P1 perché la pagina non è pronta in tempo: ripetilo.
- [ ] Limite di CPU (23 dicembre: 10 ricerche di fila sulle tre farmacie e una dopo una pausa, tutte riuscite; il consumo in Metrics non era ancora visibile). Fai 10 ricerche di fila. Se una farmacia non risponde, guarda in **Workers & Pages > farmacia > Metrics** se compare "Exceeded CPU". Il piano gratuito dà 10 ms per richiesta. Una risposta ne usa 3-7, misurati con il motore di Cloudflare su un server; la prima dopo una pausa arriva a 8-13, e i server veri possono essere diversi. Prova quindi anche una ricerca dopo qualche minuto di pausa. Se non basta, il piano a pagamento toglie il problema per circa 5 $ al mese.

## Che cosa cambia online
- Le pagine mandano una Content-Security-Policy: gira solo codice del sito, e nessun altro sito può mettere la pagina in una cornice per rubare un clic su "Allow".
- I log di Cloudflare per i Worker sono spenti. Cloudflare vede comunque l'indirizzo IP di chi visita, e conserva le chiavi delle farmacie: la pagina lo dice tra i limiti.
- Il limite di 12 ricerche in 10 minuti vale per ogni connessione. Il server ricorda solo un codice derivato dall'indirizzo, e lo cancella dopo 10 minuti.
- Le prenotazioni e la chiave della farmacia restano anche dopo una nuova pubblicazione.

## Togliere tutto
`npx wrangler delete --config dist/<rete>/wrangler.json` per ogni sito. Cancella anche chiave e prenotazioni.
