<!-- Text for the Devpost form, field by field. [Square brackets] mark what is still missing. -->

# Project name
Sottovoce

# Elevator pitch
Find who has your medicine without saying which one. Your AI agent asks each pharmacy's agent a sealed question. Only the pharmacy where you reserve reads the name.

# About the project

## Inspiration

When a medicine is in short supply, patients phone one pharmacy after another and say out loud what they need. For many medicines, that is also saying what illness they have.

Shortages are common. In the PGEU's 2025 survey, 26 of the 27 European countries that answered reported some in the past 12 months, and pharmacies spent about 12 hours a week each, on average, dealing with them [1]. In a small study of 20 people who had had trouble getting ADHD medicine, 19 of them in the United States, 16 had called several pharmacies [2].

AI agents could make those calls. But "find me this medicine" typed into a chat also reaches the AI provider and every site the agent contacts. Sottovoce, Italian for "in a low voice", does the search without saying the name.

## What it does

You pick up to four medicines in a private panel. From then on, the AI knows them only as "item 1" and "item 2".

- **Ask.** Sottovoce's agent contacts the agents of three pharmacies, each on its own website. You approve each contact first.
- **Compare.** Each pharmacy answers a sealed question that it cannot read. Your page works out who has what, and the assistant explains it: in stock now, can be ordered for tomorrow, or not listed.
- **Plan.** Ask "I finish work at 17:00. Where can I collect everything today, in one stop?" The agent turns that into a day and a time, the page works out the stops from the answers and the opening times, and the agent explains them.
- **Reserve.** Only the pharmacy you choose can read the name. It shows it to you in its own window, and you confirm there. The code appears on your side of the page, and the AI never gets it.

No AI key at hand? The page can also ask the pharmacies by itself. The sealed search and the reservation are the same, and the page says that no AI took part.

You can check this yourself. "What the AI read" shows every request that the page's agents send to the model, in full and searchable. Type your medicine's name and it says "found 0 times". The page also stops a request before it leaves if it contains a name from the catalogue.

The pharmacies, their stock and the reservations are invented. Sottovoce gives no medical advice.

## How I built it

Each of the four sites is an open agentic website, with its own agent network and its own origin. They are built with the official `agentify-website` skill and browser runtime, in plain HTML, CSS and JavaScript.

**The sealed search** is a private set intersection on the X25519 curve, using only the browser's Web Crypto. Your page turns each medicine into points on the curve and multiplies them by a secret it uses once. The pharmacy multiplies your points, and its own stock, by its own secret, and sends both back. Your page then multiplies the stock points by its secret too. Now both sides carry both secrets, and points that match mean the medicine is there. Your page always sends 8 points and the pharmacy always returns 64 of its own, filler included, so the size of a message does not show how many medicines you picked or how many it stocks.

**Why this needs an open agentic web.** One website could do this only by collecting every pharmacy's stock and every patient's question in one place. Here there is no shared database. Each pharmacy keeps its own site, stock and agent, and answers for itself.

The agents do the talking. They understand the question, contact the pharmacies, carry on when one is refused or offline, explain the results in your language and pass on the reservation. The sealed values travel beside their messages as `sly_data`, the private context in the protocol, which no model receives. The page's own code does the matching and shows the results, so a mistake by the model cannot change them. A reservation opens the pharmacy's own window, so you confirm on the site that acts on it.

**The model never decides who may read the name.** Once a reservation is sealed, the page refuses any contact with another pharmacy, even if the model picks the wrong one. A review of the project found that gap, and an automated test now covers it.

**Each pharmacy keeps its stock on a small server**, a Cloudflare Worker, because a file in the browser could be read by anyone.

I built the project with Claude Code as my coding assistant.

## What others can reuse

The pharmacy side is a kit, open source under the Apache 2.0 licence. All three pharmacies here are made from it.

- **A new pharmacy** starts with one command, `npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy"`. It takes about a second and gives a working site to edit: details, stock and style. The agent, the private stock server and the reservation window come with the kit.
- **The sealed search is one file** with no dependencies. It runs in the browser, in Node.js and on Cloudflare's engine. Another agentic website can use it to ask "do you have this?" without saying what "this" is. A second example in the kit does it for a legal advice service.

## Challenges I ran into

- **The name can leak in many places**: a tool result, an error, a consent card, the chat history. Automated tests run whole searches and reservations with a scripted model, and look for every name in the catalogue in everything the model receives.
- **Numbers leak too.** One point per medicine would show how many you picked, so filler hides it.
- **A free server gives each request 10 ms of computing time.** The first version of the sealed answer needed about that much. Rewriting two steps cut it by about half in local tests. [Check online, then update.]
- **An assistant can garble a fact it was given.** In one visit it wrote that a pharmacy "closes at 14:00 and reopens at 14:00". The agents are now told to copy the times as they are, and the page shows the hours on its own, without the AI.

## Accomplishments that I'm proud of

- In five sessions with a real AI model, an open one run locally, the agents sent 77 requests and completed three reservations. None of the requests contained a medicine's name. In one session I refused one pharmacy and another was offline, and the assistant said that they had not answered.
- Asked to guess the medicine, the assistant answered that it cannot see it.
- The page says openly what the design does not protect. A pharmacy still sees your IP address. The AI sees which pharmacies have "item 1", so someone who also knew every pharmacy's stock could narrow down the medicine. With the invented stock here, every pattern of answers fits at least three medicines, if the pharmacies answer honestly.

## What I learned

Telling a model to keep a secret is not enough: the safe way is never to give it the secret. The agents turned out to be just as useful with "item 1" as with a name.

## What's next for Sottovoce

- **Real pharmacies.** The next step is to connect the kit to a real stock system and test it with pharmacists.
- **An outside review of the cryptography.** The design is well known, but this code has not been checked by an independent expert.
- **Other private questions.** The same search could ask a clinic, a shelter or a legal service whether it offers something, without saying what you need.

## Sources

1. PGEU, *Medicine Shortages Report 2025*: https://www.pgeu.eu/wp-content/uploads/2026/03/Medicines-Shortages-Report-2025.pdf
2. Johnson et al., *Journal of Attention Disorders*, 2025: https://pmc.ncbi.nlm.nih.gov/articles/PMC11585964/

# Built with
javascript, html, css, web-crypto, x25519, cloudflare-workers, durable-objects, neuro-san, node.js

# Try it out
- https://sottovoce.zen-shared-tree.workers.dev
- [Public address of the repository]

# How to test it
**In one minute, without a key:** open Sottovoce, type "methylph" and pick Methylphenidate, 18 mg. Press "Ask the pharmacies", then "Ask all three without AI". Press "Reserve" next to Old Mill Chemist and confirm in its window.

**With the agents:**
1. Open Sottovoce. Under "Connect an AI provider", add a key for your AI provider and press "Save and start". The key stays in your browser and goes only to that provider.
2. In the private list, type "methylph" and pick Methylphenidate, 18 mg. Add Salbutamol the same way.
3. Press "Ask the pharmacies" and allow the three contacts.
4. Under item 1, press "Reserve" next to Old Mill Chemist. In the chat, press "Allow", then "Open Old Mill Chemist". Confirm in the window that opens.
5. Ask "I finish work at 17:00. Where can I collect everything today, in one stop?"
6. Scroll to "What the AI read" and search for "methylphenidate".

Public agent network file: [address of sottovoce.network.json]

# Video
[YouTube link]

# Images, in this order
Use `1-home.png` as the thumbnail too.

| File | Caption |
| --- | --- |
| `1-home.png` | Find a medicine without saying which one. |
| `3-results.png` | You see the names. The AI sees only "item 1" and "item 2". |
| `8-pharmacies.png` | Three separate websites, each with its own agent and private stock, all made from the same open source kit. |
| `7-diagram.png` | Who reads what, from the search to the code. |
| `6-what-the-ai-read.png` | Every request sent to the AI. The medicine's name: found 0 times. |
| `4-pharmacy-window.png` | Only the pharmacy you choose opens the name, in its own window. |
| `5-reserved.png` | The code stays on your private side. |
| `2-consent.png` | You approve each pharmacy before it is contacted. |
