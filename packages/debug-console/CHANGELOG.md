# Changelog

## 0.3.13 (2026-12-28)

- The Evaluate button and the names in a result have their colors at once in a folder you have just trusted, not only after a reload of the window.

## 0.3.12 (2026-12-28)

- The Evaluate window stays above the editor by itself. It was brought to the front again and again before, so the editor flickered and lost the focus while you selected code there.

## 0.3.11 (2026-12-24)

- In VS Code the floating debug toolbar no longer covers the input field of the Evaluate window.

## 0.3.10 (2026-12-24)

- **Debug a whole Procfile** with overmind or foreman: a `procfile` entry in `launch.json` starts everything in it, with breakpoints in every Ruby process you name. The output of all of them is in the Debug Console, and Stop ends them all. Cmd+click opens the files that Rails names in it.
- Evaluating a Ruby method with a breakpoint inside no longer hangs: evaluated code runs past breakpoints, as in RubyMine.

## 0.3.8 (2026-12-24)

- The Evaluate window stays above the editor in VS Code. Cursor hides such a window behind the editor, so there Evaluate is a view in Run and Debug. Drag it to the panel below for more width.
- The code in it has the same colors as in the editor: the grammar in use, the names your language server marks, bracket pairs and the patterns of the Highlight extension.
- Drag the lower edge of the input field to make it higher or lower. One line becomes several and folds back.
- A server started by debugging no longer outlives the editor and holds its port: it is stopped when the editor closes, reloads or crashes. `ideKit.debugConsole.stopServersOnExit` turns this off.
- Reopening Evaluate no longer loses an answer that is still on its way.

## 0.3.0 (2026-12-24)

- **Evaluate Expression**: stopped at a breakpoint, right-click or press Option+F8 to open a window like the one in RubyMine and IntelliJ IDEA. It takes several lines of code, completes them from the running program, shows the result as a tree and keeps a history.
- Shift+Cmd+Enter in that window adds the expression to Watches.

## 0.2.3 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.2 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.1 (2026-12-14)

- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
