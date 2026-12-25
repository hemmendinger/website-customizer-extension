# Working on this repository

A personal browser extension (Chrome and Firefox) that customizes websites. First website: claude.ai. Read
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing code; it says where things belong and has recipes for
common changes.

## Rules

- **Never act on the real claude.ai without being asked in this conversation:** no tests, no clicks, no sign-ins.
  `npm run smoke` runs against a local stand-in and is always fine.
- **Never send a message on claude.ai**, and never touch anything there but the model and effort controls.
- **Ask before** pushing, adding or upgrading a dependency, or changing the manifest's permissions or addresses.
- **Loading the extension into an everyday browser is the owner's job.** `release/` is only written by
  `npm run release -- --yes`, from a clean commit.
- **Kalshi is parked.** Do not research, design or build it until asked.

## Before you commit

`npm run check` has to pass. After a change to page code, run `npm run smoke` as well.

When the guards complain, look at what they found first. `npm run guards -- --update` accepts it, and each new entry
in `tools/guards/bundle-baseline.json` needs a `why` in your own words.

## Conventions

- Everything that acts on a page goes through `core/page-actions`. Do not add a second way.
- What we know about a website's markup goes into its `adapter/locators.ts`, with the evidence in `docs/research`.
- Whatever a feature sets up must end with its `signal`.
- Data from storage, messages and pages goes through `core/parse.ts` or a parser like it. No casts.
- Comments say why, in short plain sentences. Names say what.
- A decision that is hard to reverse gets a record in `docs/adr`. A guess goes into `docs/ASSUMPTIONS.md`.
