# IDE Kit: Find in Files

A JetBrains-style Find in Files popup with live preview in one reusable tab, match case, words and regex toggles.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/find-in-files.png" alt="Find in Files popup with matches and a live preview"></p>

- **Find in Files** (Cmd+Shift+F); in the selected folder when the explorer has focus.
- Match case, words and regex toggles.
- Results are sorted by file path, as in RubyMine, with the current file on top; in a Rails app this puts `spec/` after `app/`, `config/`, `db/` and `lib/`.
- It shows up to 500 results and skips what is rarely searched: files ignored by git, `log`, `tmp`, `coverage`, `node_modules`, `vendor/bundle`, built assets and `*.lock`.
- Results [preview the same way as Search Files](https://github.com/lNewSkyl/ide-kit#search-files): one reusable tab, Escape returns.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Find in Files… | `ideKit.findInFiles` |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"cmd+shift+f","command":"ideKit.findInFiles","when":"!explorerResourceIsFolder || !filesExplorerFocus"},
  {"key":"cmd+shift+f","command":"ideKit.findInFiles","when":"explorerResourceIsFolder && filesExplorerFocus"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#find-in-files), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
