# 4. Drive the site's own menu

Accepted, 2026-12-24. Changed on 2026-12-25, after the first use in an everyday browser; see the end.

## Context

claude.ai has no official way for an extension to change the model or the effort. There are three unofficial ones:
call its private API, reach into its React code, or click its menu.

## Decision

Click its menu, the way you would.

- It uses only what the site shows to everyone, so the site's own checks and side effects all apply.
- It needs no code in the page's own world, no network access and no extra permission.
- Success can be checked where you would look: on the site's model button.

**Clicks only.** The [live check](../research/claude-menu-live-check.md) showed that clicks alone can open the
menu, pick and close it again. Escape and arrow keys are not needed, and Escape can also stop a running reply.

**Elements are found by meaning:** test ids, roles, states and visible text, never by class names. All of it is in
`adapter/locators.ts`.

**The buttons are there from the start,** one for each family of models. The extension brings the list of models of
2026-12-24 with it. Every click on a model button reads the menu anyway, so it finds out about new versions then. It
never forgets a model, because a list can be short for a while.

**A button never selects an older version than the one it shows.** If claude.ai does not offer that one, or a newer
one, the button waits a second in case it comes late, and then says so.

**The menu is out of sight while the extension uses it.** It is only made transparent, because a menu that is really
hidden cannot take the focus and then does not work. A menu that you open yourself looks as always.

**The toolbar stands right behind the model button.** That button changes its width with every model and level. The
row is aligned to the right, so anything in front of the button would move along, and a second click on an arrow
would hit something else.

## Consequences

- You cannot see what the menu offers. So when a model is missing and the list is short, the toolbar names what
  there is.
- A button may show an old version until a model button is used for the first time.
- It needs claude.ai in English: the button's label and two menu rows are recognised by their words. In another
  language the toolbar does not appear.
- When claude.ai changes its menu, this breaks. It is meant to break loudly and harmlessly.
- Anthropic's terms restrict automated access to claude.ai. See the first point in
  [ASSUMPTIONS.md](../ASSUMPTIONS.md).

## What changed on 2026-12-25, and why

Version 0.1.0 began with a "Set up models" button. It read the menu and made a button for each family in the main
list. The menu was visible, on the grounds that a menu you can see is easier to trust and to debug.

In its owner's Firefox, the main list had a single family at that moment. So there was a single button, for the model
that was selected already, and a click on it opened the menu and closed it again. Nobody could have made sense of
that. Why the list was so short is [not known](../research/claude-menu-live-check.md#later-observations).

- A first step that can go wrong is gone, and with it the need to understand it.
- A click on the button of the current model does nothing.
- A menu that opens and closes by itself does not look trustworthy. It looks broken.
