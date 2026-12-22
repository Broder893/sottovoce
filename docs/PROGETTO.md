# Sottovoce: il progetto

*Find a medicine without telling anyone what you take.*

## Problema
Quando una medicina manca, il paziente chiama una farmacia dopo l'altra. Ogni volta dice ad alta voce che cosa prende, cioè spesso che malattia ha. E spesso la farmacia non dice che cosa ha in magazzino. Numeri e fonti in `docs/FONTI.md`.

Con gli agenti il problema peggiora: chi scrive "mi serve il farmaco X" in una chat lo dice anche al fornitore del modello e a ogni sito contattato.

## Idea
Il paziente sceglie la medicina in un riquadro privato della pagina. I suoi agenti chiedono a più farmacie, ognuna con il proprio sito, usando una richiesta cifrata.
- **L'AI** organizza la ricerca e spiega i risultati, ma non vede mai il nome della medicina.
- **Le farmacie** sanno che qualcuno ha chiesto, non che cosa.
- **Il paziente** scopre solo chi ha la sua medicina, non il resto del magazzino.
- **Solo la farmacia scelta** legge il nome, quando il paziente prenota.

## I siti
| Sito | Rete | In locale | Ruolo |
| --- | --- | --- | --- |
| Sottovoce | `sottovoce` | http://127.0.0.1:8080 | L'aiutante del paziente |
| Harbour Street Pharmacy | `harbour_street` | http://localhost:8081 | Farmacia inventata |
| Old Mill Chemist | `old_mill` | http://localhost:8082 | Farmacia inventata |
| Lantern Pharmacy | `lantern` | http://localhost:8083 | Farmacia inventata, senza la medicina cercata |

Le farmacie nascono tutte dallo stesso kit (`kit/`), con aspetto e scorte diverse. Il paziente sta su un host diverso, così il cookie della sua chiave non arriva alle farmacie.

Ogni farmacia ha un **piccolo server** (Cloudflare Worker; in locale Node). Tiene le scorte e la chiave privata. In un sito solo statico le scorte sarebbero leggibili da chiunque nel browser.

## La ricerca cifrata
Intersezione privata di insiemi su X25519, solo con Web Crypto (`kit/sealed-search.js`).
1. La pagina trasforma ogni voce in un punto, lo moltiplica per un segreto usa e getta e aggiunge riempitivi: partono sempre 8 punti.
2. Il server della farmacia moltiplica quei punti per il proprio segreto e aggiunge le sue scorte, moltiplicate allo stesso modo, sempre 64 punti.
3. Solo la pagina del paziente può confrontare i due gruppi.

Le voci sono `have:<id>` (disponibile ora) e `tomorrow:<id>` (ordinabile per domani): fino a 4 medicine per richiesta. Un segreto nuovo per ogni farmacia, così due farmacie non possono confrontare le richieste.

La prenotazione viaggia cifrata con la chiave pubblica della farmacia scelta: un'altra farmacia che la ricevesse non potrebbe leggerla.

I dati cifrati passano tra i siti come `sly_data`, il contesto privato previsto dalla specifica. Il modello non li riceve.

## Agenti
**Sottovoce**
- `sottovoce_guide` (front agent): capisce la richiesta, contatta le farmacie, spiega i risultati. Conosce solo "item 1", "item 2".
- `reservation_desk`: l'unico che può passare la prenotazione cifrata a una farmacia.

**Ogni farmacia**
- `<farmacia>_counter`: orari, indirizzo, servizi, risposta cifrata, prenotazione.

## Azioni
| Sito | Azione | Effetto | Condivisa |
| --- | --- | --- | --- |
| Sottovoce | `get_search_status` | read | no |
| Sottovoce | `seal_search` | read | no |
| Sottovoce | `open_answers` | read | no |
| Sottovoce | `seal_reservation` (farmacia, numero della voce) | read | no |
| Farmacia | `get_pharmacy_info` | read | `"*"` |
| Farmacia | `answer_sealed_search` | read | `"*"` |
| Farmacia | `reserve_sealed_item` | irreversible | solo l'origine esatta di Sottovoce, nella finestra della farmacia |

## Flusso
Il runtime permette una chiamata per farmacia a messaggio, 4 in totale.
1. Il paziente sceglie la medicina nel riquadro e scrive "Who has it near me?". Gli agenti chiedono alle farmacie (una carta di consenso ciascuna, sotto i 140 caratteri) e la pagina apre le risposte.
2. "Reserve it at Old Mill." Si apre la finestra di Old Mill, che decifra il nome, lo mostra e chiede conferma. Il codice torna solo sulla pagina: l'AI sa soltanto entro quando ritirare. Una prenotazione dura 2 ore di apertura.

**Guardia della chat:** se il paziente scrive nella chat il nome di una medicina del catalogo, la pagina ferma il messaggio prima dell'invio e propone il riquadro privato. È codice, non un'istruzione al modello. Un secondo controllo, prima dell'invio, ferma qualunque richiesta al modello che contenga un nome del catalogo.

**"What the AI read":** un pannello mostra per intero ogni richiesta mandata al modello e conta quante volte contiene il nome di una medicina.

## Limiti da dichiarare
- Farmacie, scorte e prenotazioni sono inventate.
- Niente consigli medici. Ricetta, dosi e sostituzioni restano al farmacista e al medico.
- La farmacia vede l'indirizzo IP e l'ora di chi chiede, come qualunque sito.
- Chi insiste può sondare le scorte poche voci alla volta: il limite di 8 punti e quello di frequenza lo rallentano, non lo rendono impossibile.
- Con catalogo corto come il nostro, il limite non basta: si legge in una volta.
- L'AI vede chi ha la "item 1". Chi conosce anche le scorte di tutte le farmacie può restringere il campo: a scaffali pieni ogni schema di risposte vale per almeno 3 medicine.
- La guardia della chat riconosce i nomi del catalogo e piccoli errori di battitura, non marchi, altri alfabeti, abbreviazioni come "amoxi" o descrizioni.
- Ricaricare la pagina o cambiare la chiave svuota la lista e dimentica i codici: niente viene salvato.
- Il protocollo segue uno schema noto, ma il nostro codice non ha avuto una revisione esterna.

## Demo (video sotto i 2 minuti)
1. Il problema, raccontato da te (15 s)
2. Scelta nel riquadro, domanda, carte di consenso (30 s)
3. Risultati e "What the AI read: 0 times" (30 s)
4. Il traffico visto da una farmacia: solo punti cifrati. Poi la prenotazione (25 s)
5. Il kit: una farmacia nuova in pochi minuti (15 s)

## Se resta tempo
1. Prova senza chiave, pagata dal sito con un tetto (`publisher_funded`)
2. Segnale anonimo delle ricerche andate a vuoto, per vedere le carenze prima
3. Italiano nella pagina di Sottovoce
4. Quarta farmacia, creata nel video con il kit
