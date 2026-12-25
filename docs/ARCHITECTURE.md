# Architecture

One browser extension, one TypeScript codebase, two builds: Chrome and Firefox. It is made to hold
customizations for several websites. claude.ai is the first.

What matters, in this order:

1. **Safety.** It acts on a page only because you clicked or pressed a key, and only on the controls it is for.
2. **Resilience.** Websites change without notice. A feature then stops and says why; it does not guess.
3. **Room to grow.** A new feature or website gets its own folder and a line or two in a list.
4. **Tests that mean something.** Page knowledge sits in one place, logic is pure.
5. **Little ceremony.** One person maintains this.

## The parts

```text
src/
  entrypoints/        what the browser loads. They plug the parts together and do nothing else
    claude.content/     runs on claude.ai
    popup/              status and an on/off switch for each feature
    options/            the settings page
  core/               knows no website
    feature.ts site.ts  what a feature and a website are
    runtime.ts          starts and stops features, keeps failures apart
    settings.ts         what is stored: each feature's switch and its options
    health.ts status.ts how a feature is doing, and how the popup asks
    ports.ts            the few things we need from the browser, as interfaces
    dom/                watching a page, seeing key presses first, shortcuts, timing
    page-actions/       the only code that acts on a page
    toolbar/            our own row of buttons inside a page
  platform/           implements the ports with the real browser API
  sites/claude/
    info.ts             name, addresses and features. For everyone
    site.ts             the same with its code. For the content script
    adapter/            everything we know about claude.ai's markup
    domain/             pure logic: model names, versions, effort levels
    features/<name>/    settings.ts (its options) and feature.ts (what it does)
    options/            claude.ai's part of the settings page
    fixtures/           a stand-in for claude.ai, for tests
  ui/                 helpers for the popup and the settings page
tools/                check, guards, smoke test, release
```

## Who may import whom

[layers.ts](../tools/guards/layers.ts) has the table: for each kind of file, what it may import. Everything else is
forbidden, packages included. Lint enforces it, no file can switch a rule off, and a test proves that each row
holds. The ideas behind it:

- `core` knows no website, and no website knows another.
- Only the menu driver and our own toolbar use the actuator. Features act on a page through their website's
  adapter, and see nothing of it but `page.ts`.
- `domain` imports nothing from outside its folder. It is also type-checked without the DOM.
- The popup and the settings page contain no page code. So `info.ts` and a feature's `settings.ts`, which they
  share with the content script, may not import any either.
- Only `platform` and the content scripts use WXT. Nobody uses another package.
- Tests and fixtures may import anything.

## What happens when you click a model button

1. The **input hub** ([input-hub.ts](../src/core/dom/input-hub.ts)) sees the click before the page does and
   offers it to the toolbar.
2. The **toolbar** ([toolbar.ts](../src/core/toolbar/toolbar.ts)) keeps it from the page and trades it for a
   **gesture**: proof that you, not a script, have just asked this feature for something.
3. The **feature** ([feature.ts](../src/sites/claude/features/model-buttons/feature.ts)) hands the gesture to a
   command of the page model.
4. The **adapter** ([model-menu.ts](../src/sites/claude/adapter/model-menu.ts)) waits for its turn and asks the
   menu driver for a session.
5. The **menu driver** ([menu-driver.ts](../src/core/page-actions/menu-driver.ts)) cashes in the gesture and
   clicks the site's menu open. Until the end it keeps that menu out of your sight, and your keys and clicks out of
   the menu. The adapter finds the row; the driver checks it once more and clicks it. Then it makes sure that the
   menu is closed, waits until it is gone, and puts the focus back.
6. The adapter waits until the site's own model button shows the new model. If it does not, the command has
   failed and the toolbar says so.
7. The change of that label reaches the features, and they redraw their buttons.

The keyboard shortcut takes the same way from step 3 on.

## The life of a feature

The [runtime](../src/core/runtime.ts) runs a feature while three things are true: the address is one the site
is meant for, the feature is turned on, and it has not failed. It gives the feature an `AbortSignal`. When one
of the three changes, or the feature's options do, the signal aborts. **There is no other clean-up hook:**
everything a feature sets up must end with that signal. What it is doing to the page at that moment ends too.

A feature reports `ok`, `idle` (nothing to do here) or `off` (with a reason). The popup shows it.

## How to …

**Add a feature to claude.ai**

1. Make `sites/claude/features/<name>/settings.ts` with its `FeatureInfo`: id, title, description, options.
2. Make `feature.ts` next to it with `defineFeature(info, start)`. Begin with `createCommandRunner`, which keeps
   the status for the popup up to date. Buttons go into `page.toolbar.addSection(order, signal)`; 10 is the model
   buttons, 20 the arrows. If it needs something new from the page, add that to `adapter/`, not to the feature.
3. Add the info to `info.ts` and the feature to `site.ts`, in the same order. A test compares the two.
4. If it has options, add a part to `sites/claude/options/section.ts`.
5. Test it in a `feature.test.ts` of its own, on the stand-in page. `start()` in
   [claude.test.ts](../src/sites/claude/claude.test.ts) shows how; the second test that needs it is the time to
   move it to `fixtures/`.

**Add a website**

1. Make `sites/<site>/` like `sites/claude/`: at least `info.ts`, `site.ts` and an adapter that opens the page.
2. Make `entrypoints/<site>.content/index.ts` like the one for claude.ai.
3. Add its info to `sites/index.ts`, and its settings section, if any, to `entrypoints/options/main.ts`.
4. Run `npm run check`. The guards fail and show the new address and what the new code does to a page. If all of
   it is right, run `npm run guards -- --update`, which builds again and accepts it. Then write a `why` for each
   new entry in `tools/guards/bundle-baseline.json`.

**Repair it after claude.ai has changed**

1. The popup says what failed. Look at the page by hand and update
   [the record of the last live check](research/claude-menu-live-check.md).
2. Change the [stand-in page](../src/sites/claude/fixtures/fake-claude.ts) to behave like the real one. The
   tests now fail where the extension does.
3. Fix [locators.ts](../src/sites/claude/adapter/locators.ts), or
   [selection.ts](../src/sites/claude/domain/selection.ts) if the wording of the model button's label has changed.
   Most repairs should end there.

## Checks

| Command           | What it does                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`   | Format, lint, types, tests, both builds, guards. The bar for every commit.                                                                   |
| `npm test`        | Unit tests. Page code runs in jsdom against the stand-in page.                                                                               |
| `npm run guards`  | Compares the finished builds with the approved list of page actions, network calls and permissions.                                          |
| `npm run smoke`   | Runs both builds in the installed Chrome and Firefox against the stand-in page, with real mouse and key events. It never contacts claude.ai. |
| `npm run release` | Runs the check and the smoke test, then shows what would change in `release/`; `-- --yes` writes it.                                         |

What no automatic check can tell is in the [checklist for the live site](verification-checklist.md).

## Why it is like this

The reasons are in the decision records: [parts and contracts](adr/0001-parts-and-contracts.md) ·
[toolchain](adr/0002-toolchain.md) · [safety](adr/0003-safety.md) ·
[driving the site's own menu](adr/0004-drive-the-sites-own-menu.md) · [shortcuts](adr/0005-shortcuts.md).
What was assumed along the way is in [ASSUMPTIONS.md](ASSUMPTIONS.md).
