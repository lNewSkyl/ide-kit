# IDE Kit: Rails I18n

Hover, go to definition, and create or edit translations for Rails i18n keys from the editor.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/haml-i18n.png" width="700" alt="Haml view where translation keys are shown as their English text"></p>

- Keys show as their English text right in the code; point at one to see the full key, the text and its file.
- Go to definition jumps to the key in `config/locales`.
- Create or edit a translation from the editor context menu, or turn the selected text into one. Keys without a translation are marked.
- Works with the English locale (`en`) only. It reads the locale files with your project's Ruby, so Ruby has to be installed.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Create I18n Translation… | `ideKit.i18n.create` |
| IDE Kit: Edit I18n Translation… | `ideKit.i18n.edit` |
| IDE Kit: Reload Translations | `ideKit.i18n.reload` |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#rails-i18n), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
