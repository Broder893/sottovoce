# Piano

Scadenza: **lunedì 11 gennaio 2027, ore 17:00 italiane**. Obiettivo: consegnare il 10.
Le date sono una proposta: spostale in base agli esami.

## 0. Preparazione (22-23 dicembre)
- [x] `npm run setup` finisce con quattro OK (Chrome sostituito da Brave: `CHROME="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"`)
- [x] Tema scelto e fonti verificate
- [ ] `npm run demo`: provati i siti ufficiali collegati, con una mia chiave
- [x] Iscritto su Devpost ("Join hackathon") il 23 dicembre
- Voucher Otari: esaurito. Il codice risulta già usato e gli organizzatori non ne hanno altri
- [ ] Riletto `docs/PROGETTO.md`
- [ ] Parlato con un farmacista (10 minuti)

## 1. Il cuore: la ricerca cifrata (22-24 dicembre)
- [x] `kit/sealed-search.js`: ricerca e prenotazione cifrate, con test
- [x] Prova con il runtime ufficiale su quattro origini e un modello simulato: il modello non vede mai il nome (prenotazione senza la finestra di conferma, che arriva nella fase 3)

## 2. I siti (24-29 dicembre)
- [x] Server della farmacia (`kit/pharmacy-server.js`): scorte, risposta cifrata, prenotazione, limite di frequenza; stesso codice in locale e per Cloudflare (su Cloudflare vero si prova nella fase 4)
- [x] Pagina di Sottovoce: riquadro privato, risultati, guardia della chat, "What the AI read"
- [x] Tre farmacie dallo stesso kit, con aspetto diverso

## 3. Gli agenti (30 dicembre - 3 gennaio)
- [x] Rete di Sottovoce e delle farmacie con la skill ufficiale
- [x] Prenotazione nella finestra della farmacia
- [x] Test automatico: cerca il nome della medicina in tutto ciò che riceve il modello
- [x] Provato con un modello vero: trovata, non trovata, rifiuto, farmacia spenta. Modello aperto Qwen3.5 9B in locale, anche in italiano
- [x] Ripetuto con un fornitore online e una chiave vera: OpenRouter, modello gratuito `nvidia/nemotron-3-ultra-550b-a55b:free`. Visita completa in Brave. In una ricerca misurata a parte, tre risposte in 23 s dall'ultimo consenso (limite 90 s). Costo zero
- Prova con Otari (il fornitore predefinito): saltata, perché senza voucher si paga. È facoltativo
- [x] `npm run check` passa (modello simulato; resta solo l'avviso HTTPS, che sparisce online)

## 3 bis. Più ambizioso (24 dicembre)
- [x] Cinque revisioni indipendenti: giuria, sicurezza, primo uso, test, risultato finale. Test tutti riusciti, controllo dei giudici 22 su 22 con il motore di Cloudflare in locale
- [x] Chiuso il buco: una prenotazione sigillata non può più andare alla farmacia sbagliata
- [x] Prova senza chiave: ricerca e prenotazione vere, a 1440 e 393 px, in locale
- [x] "Una sola tappa dopo il lavoro": piano calcolato dalla pagina
- [x] Ripubblicato online il 24 dicembre: controllo dei giudici 22 su 22 (4 ripetuti dopo errori di rete), ricerca e prenotazione senza chiave riuscite
- [ ] La stessa domanda con un modello vero. Primo tentativo il 24 dicembre con `nvidia/nemotron-3.5-lightning:free`: nome mai visto in 13 richieste, ma le farmacie interpellate una alla volta e 90 s superati. Dopo: 10 richieste invece di 14, e se l'assistente non finisce la pagina propone di chiedere da sola
- [x] `npm run new-pharmacy` (0,6-0,8 s misurati) e un secondo esempio senza farmacie
- [ ] Ripubblicata anche questa correzione

## 4. Online (4-6 gennaio)
- [x] `npm run online`: prepara i siti con indirizzi HTTPS e intestazioni giuste (`docs/ONLINE.md`). Provato con il motore di Cloudflare in locale
- [ ] Verificato online il limite di CPU di Cloudflare: 10 ms gratis, una risposta ne costa 3-7 nel suo motore in locale, la prima dopo una pausa 8-13. Il 23 dicembre 31 risposte su 31 riuscite; manca da leggere il consumo in Metrics
- [x] Email personale tolta dalla cronologia dei tre branch
- [ ] Repo pubblica con licenza e README in inglese
- [x] Siti HTTPS su origini diverse, con le intestazioni giuste
- [x] Sostituiti gli indirizzi locali
- [x] Controllo ufficiale sugli indirizzi pubblici (23 dicembre, modello simulato)
- [x] Ricerca e prenotazione online con un modello vero dal computer: Brave, OpenRouter, `nvidia/nemotron-3.5-lightning:free`. Nome e codice mai nelle 17 richieste all'AI. Lantern non ha risposto in tempo
- [x] Ricerca, finestra di prenotazione e codice online su uno schermo da telefono simulato (393 px, tocco, 4G lento), senza modello: niente esce dai bordi
- [ ] La stessa prova da un telefono vero, con un modello
- [x] Ripubblicate le frasi sul termine di ritiro: online un modello gratuito aveva scritto che si ritira "after that time" invece che entro quell'ora. Corrette le istruzioni e la nota della finestra; controllo dei giudici online 22 su 22
- [ ] Riprovare quella risposta con un modello vero: il 23 dicembre la quota gratuita di OpenRouter è finita prima della prenotazione
- [x] Farmacie più rapide su una connessione lenta: il riquadro di Lantern aveva superato i 10 s del runtime. Ora le intestazioni in `scripts/online.mjs` fanno scaricare i file insieme e li tengono 10 minuti. Con 400 ms di ritardo per richiesta il riquadro si apre in 1,8 s invece di 3,6, poi in circa 10 ms. Ripubblicato il 23 dicembre: controllo dei giudici 22 su 22, e con un modello vero hanno risposto tutte e tre le farmacie
- [ ] Aggiunto alla lista ufficiale con una pull request (facoltativo)

## 5. Consegna (7-10 gennaio)
- [ ] Solo correzioni e grafica, niente funzioni nuove
- [x] Bozza del testo per Devpost (`docs/submission/devpost.md`) e traccia del video (`docs/submission/VIDEO.md`)
- [x] Screenshot e schema (`docs/submission/images/`), con le risposte di un modello vero. Testo, traccia e immagini rivisti da tre lettori indipendenti
- [ ] Screenshot rifatti con gli indirizzi pubblici
- [ ] Campi mancanti del testo: indirizzi, video
- [x] Filmato di prova sui tempi della traccia (1:52, indirizzi locali, solo per esercitarsi)
- [ ] Video registrato con la mia voce e pubblicato
- [ ] Riletto il regolamento su Devpost, soprattutto voce e testi scritti con l'AI
- [ ] Consegna inviata il 10 e riaperta per controllo
- [ ] Siti lasciati online almeno dall'11 al 18 gennaio, come chiedono gli organizzatori
