# IDE Kit: Search Files

A Search Files popup (Shift Shift) that previews files in one reusable tab and returns you where you started.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/search-files.png" width="600" alt="Search Files popup with files and their icons"></p>

- **Search Files** (Shift Shift). Each file shows its icon from the current file icon theme; themes that draw icons with a font, like Seti, get a plain file icon.
- Results come in the order of JetBrains IDEs: how well the name fits, then the alphabet. Of files with the same name, those next to the current file go first, and code goes before tests.
- Its popup, like those of [Find in Files](https://github.com/lNewSkyl/ide-kit#find-in-files) and [Rails Navigation](https://github.com/lNewSkyl/ide-kit#rails-navigation), behaves the JetBrains way:
  - one click or the arrow keys preview the result in the background, and a second click or Enter opens it;
  - previews reuse one tab and never evict your open tabs;
  - clicking into the previewed file keeps you there;
  - Escape, or a click anywhere else, returns to where you started.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Search Files | `ideKit.goToFile` |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"shift shift","command":"-workbench.action.quickOpen"},
  {"key":"shift shift","command":"ideKit.goToFile"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#search-files), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
