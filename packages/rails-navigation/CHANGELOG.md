# Changelog

## 0.2.17 (2026-12-30)

- With Workbench Look, the editor's own list no longer opens over the popup after Cmd+click on a declaration or a translation key. For keys this needs Rails I18n 0.2.12.

## 0.2.16 (2026-12-28)

- With Workbench Look, Cmd+click on a translation key in a locale file shows its usages in the same popup as for methods. Needs Rails I18n 0.2.11.

## 0.2.15 (2026-12-28)

- Cmd+click on a `let`, `subject` or helper method of the same spec goes to it at once, also without the `ruby-lsp-rspec` gem. It used to search every gem of the project first and find nothing.
- A second click on a usage opens it. Before, only Enter did, unless Workbench Look was installed.
- The description no longer promises green rows for tests in the list of usages: those come with Workbench Look.

## 0.2.14 (2026-12-28)

- Opening a test no longer jumps to another tab and back half a second later.

## 0.2.13 (2026-12-28)

- Cmd+click on the name of a class or method in its own declaration shows the usages at once. The editor used to wait for Ruby LSP, which reads every file of the project for them.
- Without Workbench Look the way from an action to its view is an arrow at the end of the line that opens with Cmd+click. The icon next to the line number, which the editor does not let anyone click, is gone there.

## 0.2.12 (2026-12-28)

- Runs and debugs RSpec from the editor in projects without the `ruby-lsp-rspec` gem. There Ruby LSP takes specs for Minitest, so its run button starts the wrong command. Works once `rubyLsp.featureFlags` has `"fullTestDiscovery": false`, which also ends the long scan of all test files.
- New setting `ideKit.railsCalls.color`: calls such as `before_action`, `has_many`, `describe` and `link_to` get a color of their own, as in RubyMine. Off by default.
- The way from an action to its view and back no longer needs Workbench Look: point at the line and click the file in the popup, or right-click the icon and pick Go to View or Action.

## 0.2.11 (2026-12-25)

- Go to Test, Go to Related and Find Usages of a controller action also know Minitest: `test/models/user_test.rb`, `test/controllers`, `test/integration`. Before, only RSpec files were found, and in a project with a `test` folder Create Test made a spec.

## 0.2.10 (2026-12-24)

- The description is up to date. Nothing changed in the extension.

## 0.2.9 (2026-12-23)

- Cmd+click on a class, constant, method or scope where it is declared always shows its usages, also while Ruby LSP is still starting or finds none. Workbench Look is no longer needed for it.
- The list of usages opens in VS Code and Devin Desktop too. There nothing used to happen.
- Find Usages works on constants assigned in a class and on methods declared with `private def`.

## 0.2.8 (2026-12-17)

- Find Usages and Cmd+click find ripgrep on any platform, not only on Apple silicon.

## 0.2.7 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.6 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.5 (2026-12-14)

- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.4 (2026-12-14)

- Cmd+click on a declaration opens Find Usages on the first click.

## 0.2.3 (2026-12-14)

- The usages popup no longer opens and closes at once when Ruby LSP answers slowly, for example right after startup.

## 0.2.2 (2026-12-13)

- A click in a previewed usage stays in that file.
- Cmd+hover over a method declaration shows a link and the hand cursor.

## 0.2.1 (2026-12-13)

- A click on the highlighted match keeps the previewed file open in Usages and Choose Declaration.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
