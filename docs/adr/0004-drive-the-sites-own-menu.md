# 4. Drive the site's own menu

Accepted, 2026-12-24

## Context

claude.ai has no official way for an extension to change the model or the effort. There are three unofficial ones:
call its private API, reach into its React code, or click its menu.

## Decision

Click its menu, visibly, the way you would.

- It uses only what the site shows to everyone, so the site's own checks and side effects all apply.
- It needs no code in the page's own world, no network access and no extra permission.
- Success can be checked where you would look: on the site's model button.

**Clicks only.** The [live check](../research/claude-menu-live-check.md) showed that clicks alone can open the
menu, pick and close it again. Escape and arrow keys are not needed, and Escape can also stop a running reply.

**Elements are found by meaning:** test ids, roles, states and visible text, never by class names. All of it is in
`adapter/locators.ts`.

**The list of models comes from the menu,** and is read only when you click "Set up models" or a model button. The
extension has no list of its own that could go out of date.

**The toolbar stands right behind the model button.** That button changes its width with every model and level. The
row is aligned to the right, so anything in front of the button would move along, and a second click on an arrow
would hit something else.

## Consequences

- The menu flashes open for a moment. Hiding it is possible later, but a menu you can see is easier to trust and
  to debug.
- It needs claude.ai in English: the button's label and two menu rows are recognised by their words. In another
  language the toolbar does not appear.
- When claude.ai changes its menu, this breaks. It is meant to break loudly and harmlessly.
- Anthropic's terms restrict automated access to claude.ai. See the first point in
  [ASSUMPTIONS.md](../ASSUMPTIONS.md).
