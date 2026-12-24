# Key check, part A: published shortcut lists

Looked up on 2026-12-24 for the "effort up" and "effort down" shortcuts on claude.ai.

- **Platforms:** Windows 10/11 and Linux (GNOME including Ubuntu, KDE Plasma 5 and 6, Cinnamon, Xfce). macOS is out of scope.
- **Browsers:** Chrome (stable 160 on Windows, 159 on Linux on that day) and Firefox 162.
- **Method:** six parallel lookups of published shortcut lists and shipped default-keybinding files. A second pass then re-opened the source of every finding that touches a candidate and tried to disprove each "not listed" result.
- **Limits:** desk research only. No key was pressed. Part B (what claude.ai itself does with each combination) and part C (real key presses in Chrome and Firefox with `tools/key-check.html`) are still to do.

## What a usable combination needs

The extension will listen for `keydown` in the capture phase inside the page, and the shortcut must work while the caret is in the prompt box. A combination is usable only if:

1. the operating system or desktop does not take it before the browser sees it,
2. the browser delivers the `keydown` to the page, and
3. taking it over does not cost the user something they rely on.

## Result

| Pair | Combination | Verdict | Deciding facts |
|---|---|---|---|
| B | `Alt+↑` / `Alt+↓` | Shortlist | No desktop or browser binding while a page has focus. Open point: Chrome on Windows may move focus to its menu button when Alt is released. |
| A | `Alt+Shift+↑` / `Alt+Shift+↓` | Shortlist | No desktop or browser binding while a page has focus. Fails for people who switch keyboard layout with Alt+Shift. |
| H | `Alt+PgUp` / `Alt+PgDn` | Shortlist, fallback | Same profile as B. Needs dedicated PgUp and PgDn keys. |
| F | `Alt+Shift+1` / `Alt+Shift+2` | Possible, weak | Fires page access keys in both browsers if claude.ai defines matching ones. An existing Claude extension binds it. Same Alt+Shift caveat as A. |
| J, K, L | `Alt+Shift+,` `.` and `[` `]` and `-` `=` | Possible, weak | Nothing bound anywhere checked. The keys sit in different places on non-US keyboards. Same Alt+Shift caveat as A. |
| C | `Ctrl+Alt+↑` / `Ctrl+Alt+↓` | Out on Linux | GNOME, Ubuntu, Cinnamon and Xfce take it before the browser. Free on Windows unless Magnifier, a screen reader or Intel graphics hotkeys are active. |
| G | `Ctrl+Alt+Shift+↑` / `Ctrl+Alt+Shift+↓` | Out on Linux | GNOME, Ubuntu and Cinnamon take it. |
| I | `Alt+Shift+PgUp` / `Alt+Shift+PgDn` | Out on Xfce | Xfce raises or lowers the browser window. |
| D | `Ctrl+Shift+↑` / `Ctrl+Shift+↓` | Out | Selects text by paragraph in the prompt box in both browsers. |
| E | `Shift+↑` / `Shift+↓` | Out while typing | Selects text by line in the prompt box in both browsers. |

Pairs A to F were the ones on `tools/key-check.html` when the lookup ran. Pairs G to L were added to the lookup as fallbacks; of those, H has since been added to that page.

### By environment

"Free" means no published use was found while a web page has focus. "Conditional" is explained in the sections below.

| Pair | Windows 10/11 | GNOME, Ubuntu | KDE Plasma 5/6 | Cinnamon | Xfce | Chrome | Firefox |
|---|---|---|---|---|---|---|---|
| A `Alt+Shift+↑↓` | free | free | free | free | free | free | free |
| B `Alt+↑↓` | free | free | free | free | free | free | free |
| C `Ctrl+Alt+↑↓` | conditional | **taken** | free | **taken** | **taken** | free | free |
| D `Ctrl+Shift+↑↓` | text selection | free | free | free | free | **taken** | **taken** |
| E `Shift+↑↓` | text selection | free | free | free | free | **taken** | **taken** |
| F `Alt+Shift+1/2` | free | free | free | free | free | conditional | conditional |
| G `Ctrl+Alt+Shift+↑↓` | conditional | **taken** | free | **taken** | probably free | free | free |
| H `Alt+PgUp/PgDn` | free | free | free | free | free | free | free |
| I `Alt+Shift+PgUp/PgDn` | free | free | free | free | **taken** | free | free |
| J, K, L `Alt+Shift+punctuation` | free | free | free | free | free | conditional | conditional |

Every pair that contains Alt+Shift (A, F, G, I, J, K, L) is free only for people who do not switch keyboard layout with Alt+Shift. See the next section.

## Conditions that cut across pairs

### Alt+Shift as a keyboard-layout switch (A, F, G, I, J, K, L)

- **Windows:** Left Alt+Shift switches to the next input language when two or more are installed. It is reported to act when the modifiers are released. No Microsoft source says whether pressing another key in between cancels the switch.
- **Linux:** the XKB option `grp:alt_shift_toggle` does the same. It is not a default of GNOME, Plasma, Cinnamon or Xfce, but installers set or preselect it for non-Latin or multi-layout setups (Fedora's Anaconda, Ubuntu's Subiquity, Debian's keyboard-configuration, Calamares). With it, the switch happens as the second modifier goes down. The third key is then expected to arrive with one modifier missing, so pair A could reach the page as `Alt+↑` or `Shift+↑`. That last step is inferred from the XKB definitions and one bug report, not tested.
- **Consequence:** A and B should never be bound to different actions. For people with several layouts, B and H are the safer pairs.

### Alt on its own (every pair that contains Alt)

- **Chrome on Windows:** pressing and releasing Alt alone moves keyboard focus to Chrome's menu button, which would take the caret out of the prompt box. Chrome skips this when Shift or Ctrl is still down at the moment Alt is released. If the page cancels the arrow's `keydown`, Windows may not notice that another key was pressed and may treat the Alt as bare. This is inferred from Wine's re-implementation of the Windows default window procedure and is **not verified on Windows**. B and H are the most exposed. Likely remedies are to leave the arrow's `keyup` uncancelled or to cancel the Alt `keyup`.
- **Chrome on Linux:** the accelerator table binds bare Alt to the same command. Whether it ever fires there was not established.
- **Firefox:** bare Alt shows the menu bar, but any other key pressed while Alt is down cancels that, as does a page that cancels Alt's own `keydown` or `keyup`. No Alt pair should open the menu bar.
- **Right Alt:** on layouts that have AltGr, right Alt reports as AltGr (Ctrl+Alt), so the shortcuts should be described as using the left Alt key. Claude Desktop's optional "quick write" feature also listens system-wide for a held right Alt when the user has turned it on.

### Ctrl+Alt (C, G)

Ctrl+Alt equals AltGr on many non-US layouts. Arrow keys type no character, so C and G would not insert text, but Microsoft's and Chromium's guidelines both advise against Ctrl+Alt shortcuts, and Chrome does not allow them in the extension `commands` API.

## Pair by pair

### B: `Alt+↑` / `Alt+↓`

- **Windows:** `Alt+↑` goes up a folder in File Explorer only; `Alt+↓` opens a focused drop-down list. Neither applies to a text editor in a browser page.
- **Linux desktops:** no default binding in GNOME, Ubuntu, Plasma, Cinnamon or Xfce. KDE uses `Alt+↑` only inside Dolphin and its file dialogs.
- **Chrome:** not in the accelerator table or the Help list. Reacts only in a focused `<select>` or date field, and in the DevTools Styles pane. No page scrolling: Chrome skips keyboard scrolling for Alt combinations on Windows and Linux.
- **Firefox:** used only in the search bar, a focused `<select>` and the DevTools editor.
- **Editor:** `prosemirror-example-setup` binds these to "join with the block above / below". Whether claude.ai loads that keymap is unknown. A capture-phase listener runs first either way.
- **Other:** NVDA uses it for sentence navigation while NVDA is running. `Alt+←` / `Alt+→` next to it are Back and Forward in both browsers, so a slip of the finger leaves the chat.

### A: `Alt+Shift+↑` / `Alt+Shift+↓`

- **Windows:** bound only while the Start menu or (Windows 11) a taskbar icon has focus. Magnifier used it for lens resizing on some versions, while Magnifier runs.
- **Linux desktops:** no default binding found in GNOME, Ubuntu, Plasma, Cinnamon or Xfce.
- **Chrome and Firefox:** no binding. A focused `<select>` probably reacts, because the code tests only that Alt is down.
- **Editor:** no stock ProseMirror or Tiptap binding; their keymaps need an exact modifier match.
- **Weakness:** the Alt+Shift layout switch described above.

### H: `Alt+PgUp` / `Alt+PgDn`

- **Windows:** Microsoft's general list gives "move up / down one screen" with no context. It is an application convention, not a system hotkey.
- **Linux desktops:** no default binding. PgUp and PgDn appear only with Super, or with Shift+Alt in Xfce (pair I).
- **Chrome and Firefox:** no binding and no scrolling. In Chrome on Windows, the numeric-keypad PgUp and PgDn with NumLock off are treated as possible Alt-code entry; the dedicated keys are not affected.
- **Other:** `Alt+Home` next to it opens the home page in Firefox. Compact keyboards need Fn for these keys. Shares the Chrome-on-Windows Alt question with B.

### F: `Alt+Shift+1` / `Alt+Shift+2`

- **Firefox:** Alt+Shift is the access-key modifier, so this activates an element with `accesskey="1"` or `"2"` if the page has one. The page can cancel it.
- **Chrome:** the access-key modifier is Alt and Shift is ignored. On a US layout the pair matches `accesskey="!"` and `"@"`; since Chrome 160 it can also fall back to the digit on layouts where the key press types a non-ASCII character. Chrome fires access keys from the character event, so cancelling `keydown` does not stop them.
- **Windows:** only if the user assigned Alt+Shift+digit to a specific input language.
- **Linux:** Firefox and Chrome use `Alt+1` to `Alt+9` for tabs. On layouts where digits need Shift, Firefox may then select tab 1 or 2 (inferred).
- **Other:** the `claude-model-presets` extension binds `Alt+Shift+1` to `Alt+Shift+9`.

### C and G: `Ctrl+Alt+↑↓` and `Ctrl+Alt+Shift+↑↓`

- **GNOME and Ubuntu:** `Ctrl+Alt+↑↓` is the default for "switch to workspace above / below" and `Ctrl+Alt+Shift+↑↓` for "move window to workspace above / below". Current GNOME lays workspaces out horizontally, so nothing visible happens, but the compositor still swallows the key press. Checked in GNOME 42 to 50. Ubuntu's override file does not change these.
- **Cinnamon:** `Ctrl+Alt+↑` opens the workspace overview and `Ctrl+Alt+↓` the window overview. `Ctrl+Alt+Shift+↑↓` moves the window between workspaces.
- **Xfce:** `Ctrl+Alt+↑↓` switches workspace. `Ctrl+Alt+Shift+↑` is listed in the defaults under a name xfwm4 does not read, so it is probably inert.
- **KDE Plasma:** free. Its desktop and window shortcuts on arrows all include Meta.
- **Windows:** Magnifier pans with `Ctrl+Alt+arrows`; Narrator, NVDA and JAWS use `Ctrl+Alt+↑↓` for table navigation (Narrator also `Ctrl+Alt+Shift+↑↓`); some Intel graphics drivers rotate the display. All only while that software is running.

### I: `Alt+Shift+PgUp` / `Alt+Shift+PgDn`

Xfce binds these to "raise window" and "lower window", so the browser window would drop behind others. No other binding found.

### J, K, L: `Alt+Shift` with `,` `.` or `[` `]` or `-` `=`

No binding found anywhere. Both browsers would treat them as access keys if a page defined matching ones, which is theoretical. Chromium's own rules ban punctuation keys in shortcuts because their positions differ between keyboard layouts.

### D and E: `Ctrl+Shift+↑↓` and `Shift+↑↓`

Standard text selection in every editable field on Windows and Linux, in both browsers: by paragraph (D) and by line (E). A page can take them over, at the cost of that editing behaviour. Claude Code's terminal uses `Shift+↑` / `Shift+↓` to raise and lower effort, which is a precedent for the meaning but not usable in a prompt box.

## claude.ai itself

- No official shortcut list for the claude.ai chat page was found. The only official web list is for Claude Docs documents, and none of its entries uses pairs A to L. "Not listed" here means undocumented, not free.
- The Claude Desktop changelog says that in an empty message box `↑` moves focus to the last message and `Ctrl+↑` brings back the last prompt. Whether the website does the same, and whether extra modifiers still trigger it, is not documented.
- Which editor keymaps the prompt box loads, and whether the page defines any `accesskey` attributes, is not public.
- Prior art: `claude-web-shortcuts` binds `Alt+1/2/3` (models), `Alt+0` (cycle model) and `Alt+9` (cycle effort). `claude-model-presets` binds `Alt+Shift+1` to `9`; its author chose Alt+Shift over Alt because of Firefox's menu bar and warns against Ctrl+Alt. Both listen for `keydown` in the capture phase from a content script, as planned here.

## The development machine

Read locally on the same day: one input language (US layout) and no Intel graphics. So neither the Alt+Shift language switch nor Intel's rotation hotkeys apply there.

## Not verified

- Whether releasing Alt after a page-cancelled `Alt+↑↓` or `Alt+PgUp/PgDn` focuses Chrome's menu button on Windows, and what bare Alt does in Chrome on Linux.
- Whether an arrow pressed between Alt+Shift going down and coming up cancels the Windows language switch.
- Whether Magnifier, Narrator, NVDA, JAWS or Intel hotkeys take the key before the browser, or pass it on.
- Distribution overrides beyond Ubuntu's (Fedora, Kubuntu, Linux Mint, Xubuntu), and Xfce's experimental Wayland session.
- The Mozilla support shortcut page did not load for an automated reader; the Firefox results rest on Firefox's source instead.
- Almost every "the page can override this" statement is reasoning from source code, not a test.

## To check in parts B and C

1. Chrome on Windows: press `Alt+↑↓` and `Alt+PgUp/PgDn` with the page taking the key over. Does focus jump to Chrome's menu button when Alt is released? Try releasing Alt first, then the arrow first.
2. On claude.ai: each shortlisted pair with the prompt box empty, with text, with text selected, and with nothing focused.
3. Whether claude.ai defines any `accesskey` attributes (decides F).
4. claude.ai's in-app shortcut list, if it has one. A third-party page says `Ctrl+/` opens it.
5. Firefox: the same presses, confirming the menu bar stays closed.
6. On a Linux machine with GNOME, if one is available: `Ctrl+Alt+↑` should show up as a `keyup` with no `keydown`, which is the sign that the desktop took the key.

## Notes for the shortcut listener

Found while building and reviewing `tools/key-check.html`. Read from browser source or reasoned from it, not observed:

- In Chrome on Windows an auto-repeat can arrive with `repeat` false while Alt is held, right after another key of the combination is let go. A listener should keep its own record of which keys are down instead of trusting `repeat` alone.
- If the modifier is let go before the main key, the main key's later repeats arrive as a different combination (plain `↑` after `Alt+↑`). They would move the caret or scroll unless the listener keeps claiming that key until its `keyup`.
- How much the page claims may decide whether Chrome's menu button takes the focus when Alt comes up. The test page compares two ways: claiming the `keydown` only, and also claiming the key's `keyup` plus `preventDefault` on the `keyup` of the modifiers.
- A page learns that focus moved to Chrome's toolbar from a window `blur`. Firefox activates its menu bar without one, so a page cannot detect that at all.

## Sources

Chrome

- [Chrome keyboard shortcuts (Help)](https://support.google.com/chrome/answer/157179?hl=en)
- [Accelerator table](https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/ui/accelerator_table.cc)
- [Editing key bindings](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/editing/editing_behavior.cc)
- [Keyboard scrolling and access keys](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/input/keyboard_event_manager.cc), [access keys fire from the character event](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/frame/web_frame_widget_impl.cc)
- [Bare Alt on Windows](https://raw.githubusercontent.com/chromium/chromium/main/ui/views/win/hwnd_message_handler.cc), [Wine's default window procedure](https://raw.githubusercontent.com/wine-mirror/wine/master/dlls/win32u/defwnd.c)
- [`<select>` key handling](https://raw.githubusercontent.com/chromium/chromium/main/third_party/blink/renderer/core/html/forms/select_type.cc)
- [Chromium shortcut guidelines](https://raw.githubusercontent.com/chromium/chromium/main/docs/ui/learn/keyboard_shortcuts.md), [chrome.commands](https://developer.chrome.com/docs/extensions/reference/api/commands), [DevTools shortcuts](https://developer.chrome.com/docs/devtools/shortcuts)

Firefox

- [Built-in editing and navigation keys](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/dom/events/ShortcutKeyDefinitions.cpp)
- [Main window key definitions](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/browser/base/content/browser-sets.inc.xhtml)
- [Alt key and menu bar](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/dom/xul/MenuBarListener.cpp)
- [`ui.key.*` preferences](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/modules/libpref/init/StaticPrefList.yaml), [access-key candidates](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/widget/WidgetEventImpl.cpp)
- [`<select>` key handling](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/dom/html/HTMLSelectElement.cpp), [GTK native key bindings](https://raw.githubusercontent.com/mozilla-firefox/firefox/release/widget/gtk/NativeKeyBindings.cpp)

Windows

- [Keyboard shortcuts in Windows](https://support.microsoft.com/en-us/windows/keyboard-shortcuts-in-windows-dcc61a57-8ff0-cffe-9796-cb9706c75eec)
- [Accessibility shortcuts](https://support.microsoft.com/en-us/windows/windows-keyboard-shortcuts-for-accessibility-021bcb62-45c8-e4ef-1e4f-41b8c1fc87fd), [Magnifier](https://support.microsoft.com/en-us/accessibility/windows/magnifier/magnifier-keyboard-shortcuts-and-touch-gestures), [Narrator](https://support.microsoft.com/en-us/Accessibility/windows/narrator/appendix-b-narrator-keyboard-commands-and-touch-gestures)
- [WM_SYSKEYUP](https://learn.microsoft.com/en-us/windows/win32/inputdev/wm-syskeyup), [Windows UX guide: keyboard](https://learn.microsoft.com/en-us/windows/win32/uxguide/inter-keyboard)
- [Input-language hot keys (Michael Kaplan)](https://archives.miloush.net/michkap/archive/2008/07/15/8730381.html)
- [NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html), [JAWS hotkeys](https://www.freedomscientific.com/training/jaws/hotkeys/)

Linux desktops

- [GNOME window-manager keybinding defaults](https://gitlab.gnome.org/GNOME/gsettings-desktop-schemas/-/raw/master/schemas/org.gnome.desktop.wm.keybindings.gschema.xml.in), [mutter key handling](https://gitlab.gnome.org/GNOME/mutter/-/raw/main/src/core/keybindings.c), [GNOME Shell workspace handlers](https://gitlab.gnome.org/GNOME/gnome-shell/-/raw/main/js/ui/windowManager.js)
- [GNOME Shell issue 2633](https://gitlab.gnome.org/GNOME/gnome-shell/-/issues/2633), [mutter issue 164](https://gitlab.gnome.org/GNOME/mutter/-/issues/164)
- [Ubuntu settings override](https://git.launchpad.net/~ubuntu-desktop/ubuntu/+source/ubuntu-settings/plain/debian/ubuntu-settings.gsettings-override)
- [XKB layout-switch definitions](https://gitlab.freedesktop.org/xkeyboard-config/xkeyboard-config/-/raw/master/symbols/group), [Anaconda](https://raw.githubusercontent.com/rhinstaller/anaconda/main/pyanaconda/modules/localization/localization.py), [Subiquity](https://raw.githubusercontent.com/canonical/subiquity/main/subiquity/ui/views/keyboard.py), [Debian keyboard-configuration](https://salsa.debian.org/installer-team/console-setup/-/raw/master/debian/keyboard-configuration.config), [Calamares](https://raw.githubusercontent.com/calamares/calamares/calamares/src/modules/keyboard/Config.cpp)
- [KDE common keyboard shortcuts](https://docs.kde.org/stable_kf6/en/khelpcenter/fundamentals/kbd.html), [KWin window shortcuts](https://invent.kde.org/plasma/kwin/-/raw/master/src/useractions.cpp), [KWin virtual desktops](https://invent.kde.org/plasma/kwin/-/raw/master/src/virtualdesktops.cpp)
- [Cinnamon window-manager keybindings](https://raw.githubusercontent.com/linuxmint/cinnamon-desktop/master/schemas/org.cinnamon.desktop.keybindings.wm.gschema.xml.in)
- [Xfce default shortcuts](https://gitlab.xfce.org/xfce/libxfce4ui/-/raw/master/libxfce4kbd-private/xfce4-keyboard-shortcuts.xml)

Claude and the editor

- [Claude Docs keyboard shortcuts](https://support.claude.com/en/articles/17458093-claude-docs-keyboard-shortcuts), [Claude Desktop changelog](https://claude.com/docs/cowork/changelog.md), [quick write](https://support.claude.com/en/articles/18981055-use-quick-write-in-claude-desktop)
- [Claude Code effort shortcuts](https://code.claude.com/docs/en/model-config.md)
- [prosemirror-example-setup keymap](https://raw.githubusercontent.com/ProseMirror/prosemirror-example-setup/master/src/keymap.ts), [prosemirror-view key capture](https://raw.githubusercontent.com/ProseMirror/prosemirror-view/master/src/capturekeys.ts), [Tiptap keyboard shortcuts](https://tiptap.dev/docs/editor/core-concepts/keyboard-shortcuts)
- [claude-web-shortcuts](https://github.com/Codekob/claude-web-shortcuts), [claude-model-presets](https://github.com/david-x3d/claude-model-presets)
