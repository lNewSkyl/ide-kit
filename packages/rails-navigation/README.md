# IDE Kit: Rails Navigation

Rails-aware Cmd+click, Find Usages limited to the right model, Choose Declaration, Go to Related and Go to Test.

## Features

`ide-kit.rails-navigation` · works best with Ruby LSP

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/usages.png" width="600" alt="Find Usages popup for a model method"></p>

- **Cmd+click that understands Rails.**
  - Routes helpers (`*_path`, `*_url`) jump to `config/routes.rb`.
  - Relations (`has_many :authors, class_name: 'User'`, `through:`, `source:`) jump to the model class.
  - Constants resolve to the class in the Rails autoload path.
  - It also handles methods, columns, partials, FactoryBot factories and traits, i18n keys and gem methods.
  - Cmd+click on a declaration shows its usages without waiting for other extensions: in the editor's own list, or in the Find Usages popup with [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look).
- **Choose Declaration popup.** When a method has several definitions, the one on the receiver's model wins: `Order.paid(...).recent`, `orders.paid`, `current_user.admin?`. Otherwise a RubyMine-style list opens.
- **Find Usages** (Alt+F7).
  - Results are grouped by file, line and code, with test files after the app code.
  - Usages of a scope or class method are limited to its own model: calls on other models with the same method name are skipped.
- **Go to Related** (Ctrl+Cmd+Up) and **Go to Test** (Cmd+Shift+T) for RSpec and Minitest, with a small arrow at the end of the line that links an action and its view: Cmd+click it, or point at the line and click the file in the popup. The arrow is an inlay hint, so `editor.inlayHints.enabled` has to stay on. With [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look) it is an icon next to the line number, as in RubyMine, and opens with a plain click.
- **RSpec from the editor**, also without the `ruby-lsp-rspec` gem: run and debug a file, a group or one example, with failures next to the line. Add `"rubyLsp.featureFlags": { "fullTestDiscovery": false }` to your settings, or Ruby LSP shows its own button, which starts Minitest.
- **Color for Rails calls.** Set `ideKit.railsCalls.color`, for example to `#61afef`, and `before_action`, `has_many`, `describe` or `link_to` stand out from your own methods.
- The popups preview the same way as [Search Files](https://github.com/lNewSkyl/ide-kit#search-files).

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Go to Related Symbol… | `ideKit.related.goto` |
| IDE Kit: Go to Test | `ideKit.related.test` |
| IDE Kit: Find Usages | `ideKit.usages` |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"cmd+shift+t","command":"ideKit.related.test","when":"editorTextFocus"},
  {"key":"ctrl+cmd+up","command":"ideKit.related.goto","when":"editorTextFocus"},
  {"key":"alt+f7","command":"ideKit.usages","when":"editorTextFocus && editorLangId == 'ruby'"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#rails-navigation), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
