# Sottovoce

**Find a medicine without saying which one.**

When a medicine is in short supply, patients call one pharmacy after another and say out loud
what they need. Sottovoce asks for them. It is a set of independent websites, one for the
patient and one per pharmacy, whose agents work together in the patient's browser:

- the AI runs the search but never sees the name of the medicine;
- the pharmacies learn that somebody asked, not what for;
- the patient learns who has it, and where to collect everything in as few stops as possible;
- only the pharmacy where the patient reserves reads the name.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
The pharmacies, their stock and the reservations are invented. Sottovoce gives no medical advice.

Try it: https://sottovoce.zen-shared-tree.workers.dev

Status: the four sites are online, each at its own address, and pass the official conformance check
there with a scripted model. Real models completed searches and reservations without receiving a
medicine's name: an open one run locally, and a hosted one on the public sites.

![Sottovoce after a search. On the dark side, the visitor's list with two medicines and which pharmacies have them. On the light side, the chat with the assistant.](docs/submission/images/3-results.png)

## How it works

![Who reads what. The AI provider reads only item numbers. The visitor's page holds the name and compares the answers. The pharmacies get sealed points, and only the chosen one opens the name.](docs/submission/images/7-diagram.png)

1. You pick medicines in a private panel. The page turns each one into a point on a curve and
   multiplies it by a secret it uses once.
2. The assistant asks each pharmacy, after you agree. The sealed points travel as `sly_data`,
   the private context of the agent protocol, which no model receives.
3. The pharmacy's server multiplies your points, and its own stock, by its own secret. It cannot
   tell what you asked for.
4. Your page multiplies the stock points by its secret too, compares the two and shows who has "item 1".
5. To reserve, the page seals the name to one pharmacy. You check it in that pharmacy's own window.

The page also logs every request its agents send to the AI, exactly as sent, and refuses to send
one that contains a name from the catalogue. What the design does not protect is listed under
"Limits" on the Sottovoce page.

## Try it

Open https://sottovoce.zen-shared-tree.workers.dev, or start the sites as below and open
http://127.0.0.1:8080.

Without an AI key: pick Methylphenidate, 18 mg, press "Ask the pharmacies", then "Ask all three
without AI". The sealed search and the reservation are the real ones; no agent takes part.

With the agents: add an API key under "Connect an AI provider". Then:

1. In the private list, pick Methylphenidate, 18 mg, and Salbutamol.
2. Press "Ask the pharmacies" and allow the three contacts.
3. Under item 1, press "Reserve" next to Old Mill Chemist. In the chat, press "Allow", then "Open Old
   Mill Chemist". Confirm in the window that opens.
4. Ask "I finish work at 17:00. Where can I collect everything today, in one stop?" The page works out
   the plan from the pharmacies' answers and opening times, and the assistant explains it.
5. In "What the AI read", search for "methylphenidate".

## Setup

You need Node.js 22 or newer and Google Chrome or another Chromium browser. There are no npm
packages to install.

```shell
npm run setup        # Claude Code settings, official kit, git, checks
npm run dev          # the four sites: open http://127.0.0.1:8080
npm run test         # tests, no key needed
npm run check        # build, tests, and the challenge's conformance check (takes minutes)
npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy"   # a new pharmacy from the kit
npm run online       # prepare the sites for Cloudflare Workers, in dist/. Publishes nothing
```

The assistant needs an API key from an AI provider. Type it in the page: it stays in your browser.
Tests and checks use a scripted model instead.

## Layout

- `sites/`: what each origin serves. `sites/sottovoce` is the patient's page.
- `kit/`: the encrypted search, the pharmacy server and the pharmacy's agent.
  [`kit/README.md`](kit/README.md) shows how to add a pharmacy with one command, and how to use the
  sealed search for something else. `node kit/examples/private-question.mjs` is a small example.
- `servers/`: each pharmacy's stock and its Cloudflare entry, which browsers never get. The stock is
  invented, so it is in this repository. A real pharmacy would keep it to itself.
- `tests/`: the sites' tests, kept out of the served folders.
- `docs/`: working notes, in Italian, and the submission. You do not need them to run or reuse the project.

## Licence and credits

Sottovoce is under the Apache License 2.0, in [`LICENSE`](LICENSE). The fonts in `sites/*/fonts/`
are under the SIL Open Font License, with a copy beside each.

`.claude/skills/agentify-website/` and the browser runtime come from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), Apache License 2.0.
The runtime's bundle also contains [LangChain.js](https://github.com/langchain-ai/langchainjs),
[Zod](https://github.com/colinhacks/zod), the [OpenAI client](https://github.com/openai/openai-node)
and other open source packages, under their own licences.
