# 3. Safety

Accepted, 2026-12-24

## Context

The extension presses buttons in a page where a wrong press can send a message, and it runs in a signed-in
account. "It works" is not enough; it must be hard to make it do anything else, also by mistake, also in a year.

## Decision

**What it may do is small and in one place.**

- `core/page-actions/actuator.ts` has the only calls that click on a website or move the focus there. Nothing types,
  submits, sends made-up events or uses the network.
- Only the menu driver and our own toolbar may use the actuator. The driver clicks three kinds of elements: a
  menu's button, a row that opens a submenu, and a radio row, the latter two only inside a menu it has opened
  itself. Each is checked again right before the click.

**It acts only because you did something.** Every session costs a _gesture_, which only a real click or key
press yields. It works once, for the feature whose button or shortcut you used, and expires after two seconds or
when that feature stops. Code that runs by itself has none.

**It stays out of the way.**

- Clicks, Enter and Space on our buttons never reach the page, whose message box could take them as "send".
- The menu is transparent while the extension uses it, and not a moment longer. If it cannot be closed, you can see
  it again.
- What you type while the menu is open (0.1 to 0.2 seconds, a second more if a model is missing) is dropped, so that
  it cannot land in the menu. A key that is dropped once stays dropped until you let it go. Otherwise an Enter that
  is held a little too long would go on repeating into the message box and send the message.
- A click into that menu is dropped as well. The menu may have come up right under the mouse pointer, so the click
  was meant for something else. If one of our buttons is in that place, underneath the menu, the click counts for
  the button.
- Focus goes back to where it was, unless you or the page have moved it since. That happens only when the menu is
  gone and not merely closing, because the page moves the focus itself at that point.
- If a menu opens only after we have given up on it, it is closed, unless you have used its button by then. The
  focus then goes to where you are by that time, not to where you were at the click.

**When in doubt, it does nothing.** A step that does not work ends the session; there is no second try and no
other way in. After three faults in a row the feature turns itself off until the page is loaded again or its
settings change.

**This is checked, not just promised.**

| Check                                                    | Catches                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| Lint                                                     | a forbidden call or import in our source                    |
| Bundle guard                                             | the same in the finished build, code from packages included |
| Manifest guard                                           | a new permission or website                                 |
| Tests next to a "Send" button that must never be pressed | everything else                                             |

## Consequences

- A new kind of action on a page needs a change in `page-actions`, in lint and in the bundle baseline. That is on
  purpose: it should be a decision, not a side effect.
- Lint and the guard find mistakes, not malice. They do not see calls in disguise, such as `el['cli' + 'ck']()`.
