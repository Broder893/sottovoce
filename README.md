# Sottovoce

**Find a medicine without saying which one.**

[Try it](https://sottovoce.zen-shared-tree.workers.dev) · [How it works](#how-it-works) · [Reuse the kit](kit/README.md) · [Design and limits](docs/DESIGN.md)

[![Tests](https://github.com/Broder893/sottovoce/actions/workflows/test.yml/badge.svg)](https://github.com/Broder893/sottovoce/actions/workflows/test.yml)

When a medicine runs short, you phone one pharmacy after another and say out loud what you take.
An AI agent could make those calls, but then the AI company knows too.

Sottovoce, Italian for "in a low voice", asks without saying the name. The AI works with "item 1".
The pharmacies answer a question they cannot read. Only the one where you reserve opens the name.

![Sottovoce after a search. On the dark side, the visitor's list with two medicines and the pharmacies that have them. On the light side, the chat, where the AI reads only item 1 and item 2.](docs/images/3-results.png)

The dark half of the page is yours alone. The light half is what the AI can read. The red tag is the
only thing that crosses the line.

## Try it in a minute

No key, no account:

1. Open [Sottovoce](https://sottovoce.zen-shared-tree.workers.dev), type `methylph` and pick 18 mg.
2. Press **Ask the pharmacies**, then **Ask all three without AI**.
3. Press **Reserve** next to Old Mill Chemist and confirm in its window.

That is the real sealed search and the real reservation, without the agents. To see the agents work, add
an API key under **Connect an AI provider**. Then ask: *"I finish work at 17:00. Where can I collect
everything today, in one stop?"* Afterwards, search **What the AI read** for your medicine's name.

The pharmacies, their stock and the reservations are invented. Sottovoce gives no medical advice.

## How it works

![Who reads what. The AI provider reads only item numbers. The visitor's page holds the name and compares the answers. The pharmacies get sealed points, and only the chosen one opens the name.](docs/images/7-diagram.png)

Four independent websites, each on its own origin with its own agents: one for the patient, three for
the pharmacies. There is no shared database.

1. **You pick.** The page turns each medicine into a point on a curve and multiplies it by a secret
   it uses once.
2. **The agents ask.** After you agree, Sottovoce's agent contacts each pharmacy's agent. The sealed
   points travel as `sly_data`, the part of the agent protocol that no model receives.
3. **The pharmacy answers.** Its server multiplies your points, and its own stock, by its own secret.
   It cannot tell what you asked for.
4. **Your page compares.** Only it holds the secret that makes the two lists comparable. The agent
   hears "item 1: in stock at Old Mill".
5. **You reserve.** The page seals the name to one pharmacy, which shows it to you in its own window.
   The code comes back to your side of the page, not to the AI.

| | Your medicine | That someone asked | Your messages |
| --- | --- | --- | --- |
| The AI provider | Not the name. Results can narrow it down | Yes | Yes |
| The pharmacies you ask | No | Yes | No |
| The pharmacy you reserve at | **Yes** | Yes | No |

Two safeguards do not depend on the model behaving. The page checks every request to the AI and
refuses to send one that names a medicine from its catalogue. Once a reservation is sealed, it refuses
to contact any other pharmacy. What the design does **not** protect is in [Design and limits](docs/DESIGN.md#limits).

The search is a private set intersection on X25519. It is [one file](kit/sealed-search.js) with no
dependencies, and runs in browsers, Node.js and Cloudflare Workers. The design is well known, but this
code has had no outside review.

## Make it yours

All three pharmacies come from the same kit. One command makes a fourth:

```shell
npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy"
```

You get a working site to edit, with its agent, its private stock server and its reservation window. The
sealed search also works for anything else you would rather not say aloud. This example asks a legal
advice service whether it covers a topic, without naming the topic:

```shell
node kit/examples/private-question.mjs
```

Both are explained in [`kit/README.md`](kit/README.md).

## Run it

You need Node.js 22 or newer. There is nothing to install.

```shell
git clone https://github.com/Broder893/sottovoce.git
cd sottovoce
npm run dev      # the four sites: open http://127.0.0.1:8080
npm test         # no key needed: a scripted model plays the AI
```

To run the challenge's own conformance check as well, you need Chrome or another Chromium browser:

```shell
npm run setup    # download the official kit into vendor/
npm run check    # build, tests and conformance. Takes a few minutes
```

| Folder | What is in it |
| --- | --- |
| [`sites/`](sites) | What each origin serves. `sites/sottovoce` is the patient's page |
| [`kit/`](kit) | The sealed search, the pharmacy server and the pharmacy's agent |
| [`servers/`](servers) | Each pharmacy's stock, which browsers never get. It is invented, so it is public here |
| [`tests/`](tests) | The sites' tests. The kit's are in `kit/tests/` |
| [`docs/`](docs) | [Design and limits](docs/DESIGN.md), [putting the sites online](docs/DEPLOY.md) |

## Credits and licence

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/), with Claude Code
as a coding assistant. Apache License 2.0, in [`LICENSE`](LICENSE).

`.claude/skills/agentify-website/` and the browser runtime in `sites/*/runtime/` come from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), Apache License 2.0.
The runtime's bundle contains [LangChain.js](https://github.com/langchain-ai/langchainjs),
[Zod](https://github.com/colinhacks/zod), the [OpenAI client](https://github.com/openai/openai-node) and
other open source packages, under their own licences. The fonts in `sites/*/fonts/` are under the SIL Open
Font License, with a copy beside each.
