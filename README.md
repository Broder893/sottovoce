# Sottovoce

**Find a medicine without telling anyone what you take.**

When a medicine is in short supply, patients call one pharmacy after another and say out loud
what they need. Sottovoce asks for them. It is a set of independent websites, one for the
patient and one per pharmacy, whose agents work together in the patient's browser:

- the AI runs the search but never sees the name of the medicine;
- the pharmacies learn that somebody asked, not what for;
- the patient learns who has it, not what else is on the shelf;
- only the pharmacy where the patient reserves reads the name.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
The pharmacies, their stock and the reservations are invented. Sottovoce gives no medical advice.

Status: the encrypted search and the pharmacy server work and are tested. The sites are not built yet.

## Setup

You need Node.js 22 or newer and Google Chrome or another Chromium browser. There are no npm
packages to install.

```shell
npm run setup        # Claude Code settings, official kit, git, checks
npm run test         # tests, no key needed
npm run demo         # the official linked example: http://127.0.0.1:8080 and http://localhost:8081
```

`npm run dev`, `build` and `check` work on our own sites once they exist.

## Credits

`.claude/skills/agentify-website/` and the browser runtime come from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), Apache License 2.0.
