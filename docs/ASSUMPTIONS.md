# Assumptions and open points

What was decided or assumed while this was built without asking. Every point has a number, so an answer can be as
short as "C1: use the other shortcut". Last changed for version 0.2.0.

## A. For you to decide

|     | Question                                                                                                                                                                                                                                                                | Until then                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A1  | **Are claude.ai's terms all right for you?** Anthropic's Consumer Terms restrict using the service "through automated or non-human means". The extension clicks the site's own menu by script, once for every press of a button or shortcut, and the site could notice. | It works; whether to use it is your call. Both switches in the popup turn it off. |
| A2  | **How should Firefox keep it installed?** Private signing through Mozilla (needs an account and an API key), Firefox Developer Edition with signature checks off, or loading it again after every start.                                                                | You load it by hand after every start of Firefox.                                 |
| A3  | **Should GitHub run the checks by itself?** The code has been there since 2026-12-25, in a public repository.                                                                                                                                                           | The checks run on this computer only.                                             |

## B. Assumed about claude.ai

Seen on one day, in one new and empty chat, in Chrome ([the record](research/claude-menu-live-check.md)). If one of
these is wrong, a button does nothing and says so. The [checklist](verification-checklist.md) covers them.

|     | Assumption                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Existing chats, project pages and pages with a reply being written have the same menu.                                                                                                                                                                                    |
| B2  | The site is in English. In another language the toolbar does not appear.                                                                                                                                                                                                  |
| B3  | The page has settled 0.3 seconds after it has loaded. The toolbar appears then.                                                                                                                                                                                           |
| B4  | Every page with a message box should have the toolbar, except those about the account: sign-in, settings, upgrade and the like.                                                                                                                                           |
| B5  | A model is known by its name, and the newest is the one with the highest number. "Opus 5.6 Fast" would be a family of its own, not a newer "Opus".                                                                                                                        |
| B6  | With animations on, the menu works the same way, only slower. A step may take up to one second, fading out up to half a second.                                                                                                                                           |
| B7  | An element right behind the model button survives when the page redraws itself. In the live check, one in front of the button did.                                                                                                                                        |
| B8  | In Firefox the menu works the same way. The four model buttons do work there. **But when version 0.1.0 read the menu on 2026-12-25, it showed only one family of models, and nobody knows why** ([what was seen](research/claude-menu-live-check.md#later-observations)). |
| B9  | A transparent menu works like a visible one. On claude.ai it does in Firefox. In Chrome that was tried on the stand-in page only.                                                                                                                                         |

## C. Chosen for you

|     | Choice                                                                                                                                       | Where to change it                            |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| C1  | The shortcut is `Alt+Shift+↑` / `↓`. It was chosen from published lists; **nobody has pressed it on a real keyboard yet.**                   | Settings page                                 |
| C2  | There is a button each for Fable, Opus, Sonnet and Haiku, with version numbers. Each follows the newest version.                             | Settings page                                 |
| C3  | claude.ai's menu is out of sight while a button does its work.                                                                               | [ADR 4](adr/0004-drive-the-sites-own-menu.md) |
| C4  | What you type during that moment (0.1 to 0.2 seconds, a second more if a model is missing) or click in that menu is dropped, not done later. | [ADR 3](adr/0003-safety.md)                   |
| C5  | After three failures in a row a feature turns itself off until the page is loaded again or its settings change.                              | `command-runner.ts`                           |
| C6  | When there is little room, the toolbar scrolls sideways. The arrows stay in sight.                                                           | `toolbar.css`                                 |
| C7  | Settings stay in each browser. They are not synced.                                                                                          | `platform/storage.ts`                         |
| C8  | The toolbar is to the right of claude.ai's model button. There, the arrows stay in place when the button changes its width.                  | [ADR 4](adr/0004-drive-the-sites-own-menu.md) |
| C9  | A button never selects an older version than the one it shows. If that one is gone, it says so.                                              | [ADR 4](adr/0004-drive-the-sites-own-menu.md) |

## D. Different from the plan you approved

|     | Difference                                                             | Why                                                            |
| --- | ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| D1  | The test page is written by hand instead of captured from claude.ai.   | Nothing from your account has to be in the repository.         |
| D2  | There is a test in real browsers. The plan had left it out.            | You are not there to try every step, so something else has to. |
| D3  | The menu is closed with a click, never with Escape.                    | Clicks were enough, and Escape can stop a running reply.       |
| D4  | Plain `↑` / `↓` do nothing while an arrow button has the focus.        | The shortcut works there too.                                  |
| D5  | Three more development packages: `@eslint/js`, `@types/node`, `jsdom`. | ESLint, the tools and the page tests need them.                |
| D6  | There is no "Set up models" step, and the menu is not visible.         | Your first try showed that both were confusing.                |

## E. Known and accepted

|     |                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | `npm audit` lists four advisories in a package that WXT uses while building. Nothing of it is in the extension ([ADR 2](adr/0002-toolchain.md)). |
| E2  | In Chrome, claude.ai tabs that were open while the extension was loaded or updated need a reload. Firefox takes care of them itself.             |
| E3  | The shortcut does not work while the focus is inside a frame, such as an artifact.                                                               |
| E4  | The smoke test starts the installed browsers. While Firefox has an update waiting, starting it would install that, so the test leaves it out.    |
| E5  | A model that claude.ai has dropped stays in the list on the settings page.                                                                       |
