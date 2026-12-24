# Design and limits

## The problem

When a medicine runs short, patients phone one pharmacy after another. Each time they say what they
take, which often says what illness they have. In one 2025 study of 20 people who had had trouble
getting ADHD medicine, 19 of them in the United States, 16 had called several pharmacies [1]. It is
a small study, not a general figure. Shortages are not rare: 26 of the 27 European countries that
answered the PGEU's 2025 survey reported some in the past 12 months [2].

AI agents could make the calls, but "find me this medicine" typed into a chat also reaches the AI
provider and every site the agent contacts. Telling a model to keep the name secret is not enough.
Here the model never gets it.

## One search

```mermaid
sequenceDiagram
    participant AI as AI provider
    participant P as Your page
    participant A as Pharmacy's agent
    participant S as Pharmacy's server
    P->>AI: "Who has item 1?"
    AI->>P: seal the search, ask three pharmacies
    Note over P: You agree to each contact
    P->>A: a fixed sentence + sealed points (sly_data)
    A->>S: 8 sealed points
    S->>A: the 8 points again, and 64 of its own
    A->>P: "on its way" + sealed answer (sly_data)
    Note over P: Compares the points
    P->>AI: item 1: in stock at Old Mill
```

The agents of all four networks run in your browser, on the model you choose. A pharmacy's server
sees only the sealed points.

## The sealed search

[`kit/sealed-search.js`](../kit/sealed-search.js) is a Diffie-Hellman private set intersection on
X25519, using only Web Crypto.

1. The page writes each question as text, such as `have:<id>` or `tomorrow:<id>`, and hashes it to a
   point on the curve, together with the pharmacy's name. It multiplies the points by a one-time
   secret and adds random ones until there are 8.
2. The server multiplies those 8 by its own one-time secret. It does the same to its stock list, and
   fills it with random points to 64.
3. The page multiplies the 64 by its secret. A point now in both lists is a medicine they share. The
   rest stay unreadable.

Messages always have the same size, so they show neither how many medicines you picked nor how many
the pharmacy lists. Each pharmacy gets a list sealed with a different secret, so two of them cannot
compare what they received.

A reservation is a letter sealed to one pharmacy's public key (X25519, HKDF, AES-GCM, always 512
bytes). Sending the same letter twice gives the same code, not a second pack.

## The agents

| Agent | Site | What it does |
| --- | --- | --- |
| `sottovoce_guide` | Sottovoce | Understands the question, contacts the pharmacies, explains the results |
| `reservation_desk` | Sottovoce | The only one that can pass on a sealed reservation |
| `<pharmacy>_counter` | Each pharmacy | Hours, address and services; answers sealed searches; reserves |

Matches, opening times and plans are worked out by code, never by a model. For "I finish work at 17:00.
Where can I collect everything today, in one stop?" the agent turns the sentence into a day and a time,
`plan_visit` works out the stops, and the agent explains them. If the model runs out of time after the
pharmacies have answered, the page shows their answers itself.

| Action | On | Effect | Who can call it |
| --- | --- | --- | --- |
| `get_search_status`, `seal_search`, `open_answers`, `plan_visit`, `seal_reservation` | Sottovoce | read | its own agents |
| `get_pharmacy_info`, `answer_sealed_search` | pharmacy | read | any site |
| `reserve_sealed_item` | pharmacy | irreversible | Sottovoce's exact origin, and only in the pharmacy's own window |

## What does not depend on the model

- **The name never leaves for the AI.** The page checks every request to the model, those of the
  pharmacies' agents included, and does not send one that contains a name from the catalogue. The same
  check stops a name typed into the chat and points to the private list.
- **A sealed reservation goes to one pharmacy.** Whoever held the letter could pass it to the right
  pharmacy and have it opened. So once it is sealed, the page refuses any other contact.
- **You confirm on the site that acts.** The pharmacy decrypts the name, shows it in its own window and
  holds nothing until you confirm there.
- **You can check.** "What the AI read" shows each request word for word. "What the pharmacies
  received" shows the sealed points.

## Limits

- The pharmacies, their stock and the reservations are invented.
- A pharmacy sees the IP address and the time of whoever asks, as any website does. Online, one
  company, Cloudflare, hosts all four sites and stores the pharmacies' keys.
- The AI sees the results by item number. Someone who also knew every pharmacy's stock could narrow
  down the medicine. With full shelves here, each pattern of answers fits at least 3 medicines, if every
  pharmacy answers honestly.
- Anyone can probe a pharmacy's stock a few medicines at a time. 8 points per search and 12 searches in
  10 minutes slow that down. This catalogue has 20 entries, so it can be read in one go.
- The name check knows the catalogue's generic names and small typing errors. It misses brand names,
  other alphabets, abbreviations and descriptions such as "my heart tablets".
- A dishonest pharmacy can lie, or spoil a rival's answer in the same message. The page then shows "No
  answer", never a false "In stock" for the rival.
- Any website can use up a visitor's 12 searches through the pharmacies' open bridge.
- "What the AI read" covers requests made in this page. Code on a pharmacy's own site runs out of its
  sight.
- Reloading the page empties the list and forgets the codes. Nothing is saved.
- The cryptographic design is well known, but this code has had no outside review.

## Sources

1. Johnson et al., *Journal of Attention Disorders*, 2025: https://pmc.ncbi.nlm.nih.gov/articles/PMC11585964/
2. PGEU, *Medicine Shortages Report 2025*: https://www.pgeu.eu/wp-content/uploads/2026/03/Medicines-Shortages-Report-2025.pdf
