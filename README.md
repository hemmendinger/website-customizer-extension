# Website Customizer

A browser extension for Chrome and Firefox that customizes the websites I use. One codebase, one build per
browser.

## What it does

**claude.ai**

- **Model buttons.** One click switches the model. Which models appear, in which order, and whether the version
  is shown is up to you.
- **Effort arrows.** Two arrows and a keyboard shortcut (`Alt+Shift+↑` / `Alt+Shift+↓`) raise and lower the
  effort level.

It clicks claude.ai's own model menu for you, so the menu flashes open for a moment. It never sends a message,
reads your chats or uses the network.

## Install

You need Node.js 24.14 or newer, and claude.ai in English.

```sh
npm ci
npm run release -- --yes
```

(Windows PowerShell does not run `npm` unless scripts are allowed. Write `npm.cmd` there.)

This checks everything, builds both extensions and puts them into `release/`. Then, once per browser:

- **Chrome:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose
  `release/chromium`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose
  `release/firefox/manifest.json`. Firefox forgets it when it closes.

Open claude.ai and click **Set up models** next to the model menu. The settings are behind the extension's icon.

**After an update:** run `npm run release -- --yes` again, reload the extension in the browser, then reload the
claude.ai tabs that are open.

## Work on it

After `npm ci`, run `npm run check` once. It writes `.wxt/`, which the editor and the type checks need.

| Command                      | What it does                                                              |
| ---------------------------- | ------------------------------------------------------------------------- |
| `npm run check`              | Format, lint, types, tests, both builds, guards                           |
| `npm run test:watch`         | Tests, again after every change                                           |
| `npm run smoke`              | The finished extension in real browsers, against a stand-in for claude.ai |
| `npm run guards -- --update` | Accept a changed manifest or a new page action, after looking at it       |

## Read on

- [How it is built](docs/ARCHITECTURE.md), and how to add a feature or a website
- [What was assumed](docs/ASSUMPTIONS.md) and still needs a look
- [Checklist for the live site](docs/verification-checklist.md)
