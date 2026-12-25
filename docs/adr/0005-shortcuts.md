# 5. Shortcuts

Accepted, 2026-12-24

## Context

The effort level should go up and down from the keyboard while you are typing. Plain `Shift+↑`, as in Claude Code,
selects text in a message box, so it cannot be used there.

## Decision

- **The content script listens itself,** instead of using the browser's `commands` API. Those shortcuts work in
  the whole browser and not only on claude.ai, Chrome suggests at most four of them, and in Firefox a page can
  swallow them.
- **`Alt+Shift+↑` / `Alt+Shift+↓` is the default.** `Alt+↑` / `↓`, `Alt+Page Up` / `Page Down` and "no shortcut" can
  be chosen in the settings. No browser or desktop claims any of them while a page has the focus; the
  [lookup](../research/key-check-published-shortcuts.md) has the evidence, and claude.ai did not react to them in
  the [live check](../research/claude-menu-live-check.md).
- **A fixed choice instead of free rebinding.** Each pair on offer has been looked up. A free choice would need
  its own conflict checks.
- **Keys are claimed only while the page has a model button.** Elsewhere the page gets them as always.
- **Modifiers must match exactly,** and a key that started a shortcut belongs to it until it is let go.

## Consequences

- If Alt+Shift switches the keyboard layout on a computer, one of the other pairs is the better choice.
- The shortcut does not work while the focus is inside a frame, such as an artifact, because that is a page of
  its own.
