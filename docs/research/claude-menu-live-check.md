# Live check of claude.ai's model menu

- **Date:** 2026-12-24
- **Where:** `https://claude.ai/new`, a new empty chat, Chrome 159 on Windows 10, signed in, site language
  English, reduced motion **on**, light theme.
- **How:** script-sent clicks (`element.click()`) from the page, reading only the message box's toolbar and
  the model menu. Nothing was typed or sent. Model and effort were put back to Opus 5.6, Medium, and a reload
  confirmed it.
- **Question:** can the site's own model menu be operated by script-sent clicks, reliably enough to build on?

**Answer: yes, with clicks alone.** No key events are needed.

## What each step needs

| Step | Result | Time |
| --- | --- | --- |
| Open the menu: click the selector | worked every time | 7–26 ms |
| Pick a model in the main list: click its row | 6 of 6, plus 5 more in later rounds | label changes in 20–56 ms |
| Open a submenu ("Effort", "More models"): click its row **at once** | **0 of 10** | – |
| Open a submenu after at least one animation frame | 20 of 20 | 6–14 ms |
| Pick an effort level: click its row | 8 of 8 | 19–32 ms |
| Pick a model under "More models" | 5 of 5 | 28–68 ms |
| Close without picking: click the selector again | 20 of 20, also with a submenu open | 6–19 ms |

Picking a row closes the whole menu by itself.

**The one trap:** a submenu row clicked in the same frame in which the menu appeared does nothing. Waiting for
focus to move into the menu is not enough either (0 of 5). One animation frame is (5 of 5). The code waits for
two.

## Markup

```text
form > fieldset[data-cds="ChatComposer"]
  … [data-testid="chat-input"]            the editor (contenteditable)
  … button[data-testid="chat-input-send"][type="submit"]
  div[data-cds="ChatComposerChin"]        44 px high strip under the editor
    div                                   left part
    span                                  spacer, takes the free width (351 px in a 656 px wide box)
    div[data-cds-part="chin-trailing"]    flex row, gap 2px
      button[data-testid="model-selector-dropdown"]
      …                                   permission-mode button and others
```

- **Selector:** `button[type="button"][data-testid="model-selector-dropdown"][aria-haspopup="menu"]`.
  `aria-expanded` tells whether the menu is open. `aria-controls` holds the menu's id, only while it is open.
- **Label:** `aria-label="Model: Opus 5.6 Medium"`. Two traps: a model without effort levels has no level in
  the label (`Model: Opus 3`), and at Max extra words follow (`Model: Opus 5.6 Max 4× or more usage`). The
  level is therefore found by its name, not by taking the last word.
- **Menu:** `[role="menu"]` rendered in a portal, `aria-labelledby` = the selector's id. In the new chat it opened
  below the selector (`data-side="bottom"`, `data-align="end"`).
- **Library:** Base UI, going by ids such as `base-ui-_r_1r_` and the portal's `data-base-ui-portal`. Its
  documentation tells what is likely where this record says nothing.
- **Around it:** `div#portal-root > div[data-base-ui-portal] > div[data-cds-portal] >
  div[role="presentation"][data-side] > [role="menu"]`.
- **Model rows:** `[role="menuitemradio"][data-model-id="claude-opus-5-6"]`, `aria-checked`. The name is the
  first text in the row; a description may follow.
- **Submenu rows:** `[role="menuitem"][aria-haspopup="menu"]`, told apart by their text: "Effort …" and
  "More models". Once open, `aria-controls` holds the submenu's id.
- **Effort rows:** `[role="menuitemradio"][data-effort-id]` with `low`, `medium`, `high`, `xhigh` (shown as
  "Extra") and `max`, in that order.
- **Theme:** `html[data-mode="light"]`. The toolbar row passes its text colour and font on to children.

## The models

- **Main list:** Fable 5.2, Opus 5.6, Sonnet 5.6, Haiku 5.5.
- **"More models":** Fable 5.1, Fable 5, Opus 5.5, Opus 5, Opus 4.8, Opus 4.7, Opus 4.6, Opus 3, Sonnet 5.5,
  Sonnet 5.

## Differences between models

| Model | Effort row | Levels | Also in the submenu |
| --- | --- | --- | --- |
| Opus 5.6, Opus 5.5, Haiku 5.5 | yes | Low, Medium, High, Extra, Max | – |
| Opus 4.6 | yes | Low, Medium, High, Max (no Extra) | "Extended" (`role="menuitemcheckbox"`, contains a switch) |
| Opus 3 | **no** | – | – |

Each model seems to keep its own level: Opus 4.6 came up at Max while the others were at Medium. When the
current model is one from "More models", no row in the main list is checked.

## Focus and layout

- After a pick, and after closing, focus is on the selector, not in the message box. Focusing the message box
  again works, and it was still focused 400 ms later.
- A 180 px wide element placed before the selector was still there after four model changes. The message box
  kept its size and the page logged no errors.
- The server's HTML already contains the selector, so the page may replace it while starting up. The toolbar is
  only added once the page has finished loading.

## Shortcuts

`Alt+Shift` and `Alt`, each with `↑`, `↓`, `PgUp` and `PgDn`: claude.ai did not react to any of the eight, with
the message box focused and with nothing focused. These were script-sent key events, so they show what the page
does, not what the browser or Windows does. For that, see
[key-check-published-shortcuts.md](key-check-published-shortcuts.md).

## Later observations

**2026-12-25, Firefox 162, seen by the extension's owner with version 0.1.0.** The toolbar appeared, and its setup step opened and
read the menu. But it made one button only, for Opus 5.6, the model that was selected. It made one for each family in
the main list, so that list had only one family at that moment. Not known is why. It could be that

- the other models were under "More models",
- they came a moment later, or
- they were not offered in that place, or their rows look different there.

The first two work since version 0.2.0. In the third case the toolbar now says which models it has found.

**2026-12-25, Firefox 162, the same with version 0.2.0.** The four model buttons work. So the other models can be
chosen there. What was different when version 0.1.0 read the menu is still not known.

**2026-12-25, Chrome 159, a new empty chat, looked at only.** Do claude.ai's rules for buttons get at ours? To find
out, a copy of the toolbar was put behind the model button and taken away again before the page was drawn.

- Only text styles arrive, by inheritance: colour, font, weight (435), line height and the like. None of the page's
  rules for buttons does.
- None of the elements around the model button handles the mouse or keys, going by React's own records. Only the form
  has a handler, for `submit`. Listeners on the whole document could not be seen this way.
- The free width of the row is 351 px with "Opus 5.6 Medium" selected and 11 px less with "Sonnet 5.6 Medium". Four
  models and two arrows needed 344 px. Since version 0.2.0 it should be 336 px, by calculation. With a longer name on
  the permission-mode button, the first model may be cut off.

## Not checked

- An existing chat, a project page, or a reply being written.
- Firefox. See above for what was seen there later.
- Motion switched on. The menu may then stay in the page for a moment while it fades out, so the code goes by
  `aria-expanded`, not by whether the menu is still there.
- The cursor's position in a message that already has text.
- Other site languages. The submenu rows are found by their English text.
- Whether an invisible layer covers the page while the menu is open, as is the default of Base UI, and whether the
  menu can open over our toolbar, for example at the bottom of a chat. The code is made for both.
