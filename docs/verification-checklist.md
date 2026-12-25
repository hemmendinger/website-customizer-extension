# Checklist for the live site

For what the automatic checks cannot tell: the real claude.ai, a real keyboard and the browsers' own windows.
About ten minutes per browser. Nothing here sends a message.

Date: ____ Browser: ____ Version of the extension (`release/BUILD.txt`): ____

## First run

- [ ] `release/` is loaded and the claude.ai tab has been reloaded.
- [ ] A toolbar is right of the model menu in the message box: a button each for Fable, Opus, Sonnet and Haiku, and
      two arrows. Nothing else is out of place.
- [ ] The popup shows "Working" for both features. On another website it says that it is not running.

## Model buttons

- [ ] Each button switches the model, as claude.ai's own button shows. The current one is highlighted, and a click on
      it does nothing.
- [ ] Nothing of claude.ai's menu can be seen meanwhile. When you open it yourself, it looks as always.
- [ ] With half a sentence in the message box and the cursor in its middle: after a click you can type on in the same
      place.
- [ ] Choosing a model in claude.ai's own menu moves the highlight as well.
- [ ] In a narrow window the message box still looks right.

## Effort

- [ ] The arrows go one level up and down and stop at both ends. The message that then appears moves nothing.
- [ ] A double click on an arrow goes two levels. The arrows stay under the mouse pointer.
- [ ] `Alt+Shift+↑` and `Alt+Shift+↓` do the same while you are typing. Quick presses add up.
- [ ] After the shortcut, let go of **Shift first, then Alt**, and type. The text goes into the message box, not to the
      browser's menu. _(Chrome on Windows is the one to watch.)_
- [ ] Holding the shortcut down changes the level once.

## Other places

- [ ] An existing chat, a project page, and after going from one chat to another: one toolbar each time.
- [ ] A long chat, with the message box at the bottom of the window: a double click on an arrow goes two levels there
      as well. _(The menu may open right over the arrows.)_
- [ ] While a reply is being written: the buttons work, or say why not. The reply goes on.
- [ ] Dark theme.
- [ ] With the system's animations on (the live check had them off): after a click on a model button, the menu
      closes and you can type on in the message box.

## Turning it off

- [ ] Each switch in the popup removes its buttons at once and brings them back.
- [ ] After reloading the extension, a click on the old toolbar does nothing or makes it disappear; after reloading the
      page it works again.
