# Changelog

## 0.2.21 (2026-12-30)

- When a word has several declarations and Rails Navigation is installed, only its popup opens, not the editor's own list over it. For that the extension sets `editor.gotoLocation.multipleDefinitions` to `goto`, unless you have chosen a value, and takes it back when the patch is removed.

## 0.2.20 (2026-12-28)

- The list of places where a translation key is used looks like the one for methods and opens next to the cursor.

## 0.2.19 (2026-12-28)

- After an update of the extension, reloading the window is enough to see the new look. Before, VS Code could keep the old one until it was quit and started again.

## 0.2.18 (2026-12-28)

- Terminals are no longer listed twice, as tabs on top and on the side: the extension turns the list on the side off itself.
- Tabs of test files are green in the rounded tabs of VS Code too, not only their names.
- A long branch in the title bar ends with three dots before the search field instead of running over it.
- The weekly bar of Claude Usage turns amber from 75% and red from 90%, like the 5-hour one.
- In Find in Files and usages a slow second click on a result opens it too, not only a double click.
- The description no longer lists that click: the popups open results this way themselves now.

## 0.2.17 (2026-12-28)

- Selected text stays readable in VS Code. It used to disappear behind its own background.
- Uninstalling the extension takes its patch out as soon as extensions restart. It used to take up to two full restarts of the editor.

## 0.2.16 (2026-12-24)

- Messages and settings name the editor you use instead of always Cursor.
- The colored bars also work with Claude Usage Limits, the name of Claude Usage in the VS Code Marketplace.
- Removing the extension from one editor no longer takes the patch out of Cursor as well.

## 0.2.15 (2026-12-20)

- Colors the ↓ (to pull) and ↑ (to push) arrows in the Git Branches popup blue and green.
- Colors the same arrows on the branch button in the status bar and in the title bar.

## 0.2.14 (2026-12-17)

- Setting descriptions say JetBrains-style instead of RubyMine-style.

## 0.2.13 (2026-12-17)

- The patch also finds the workbench folder in the older `electron-browser` layout.
- The branch in the title bar keeps clear of the window buttons when nothing else stands before it.

## 0.2.12 (2026-12-16)

- `ideKit.ui.selectionOverDiff` now works: Cursor draws diff backgrounds in a layer above the selection, and they are now moved below it.

## 0.2.11 (2026-12-16)

- New setting `ideKit.ui.selectionOverDiff`, on by default: the text selection is drawn above the green and gray backgrounds of changed lines, so selected text there looks selected.

## 0.2.10 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.9 (2026-12-16)

- `ideKit.ui.branchesInTitleBar` (off by default) shows the Git Branches widget at the top left of the window, in the title bar, like RubyMine. The status bar item is hidden; the copy in the title bar opens the same popup.

## 0.2.8 (2026-12-16)

- Draws the Claude Usage extension (`lnewskyl.claude-usage`) in color: two bars under the text in its Percentage bar mode and a colored pie in its Cake diagram mode (`ideKit.ui.claudeUsageBars`).

## 0.2.7 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.
- Terminal tabs on top, in the panel actions row, like the RubyMine Terminal tool window (`ideKit.ui.terminalTabsOnTop`). The extension offers once to turn off Cursor's terminal list on the side.
- Two usage bars under the IDE Kit: Claude Usage indicator in the status bar (`ideKit.ui.claudeUsageBars`).
- Rulers such as the 120 column line stay visible over diff line backgrounds (`ideKit.ui.diffRuler`).

## 0.2.6 (2026-12-14)

- The line between the side bar and the editor is drawn on the editor edge, so the Changes view no longer covers it.
- Removed the scroll restore after the change peek: it made the editor jump twice.

## 0.2.5 (2026-12-14)

- The line between the side bar and the editor is now actually visible: it is drawn as the side bar border in the line-number color, on whichever side the side bar really is (Cursor marks a left side bar as "right").
- After the inline change peek closes, the editor scrolls back to where it was before it opened (`ideKit.ui.keepScrollAfterChangePeek`).

## 0.2.4 (2026-12-14)

- A thin line separates the side bar from the editor (`ideKit.ui.sidebarSeparator`).
- Clicking outside the inline change peek closes it (`ideKit.ui.closeChangePeekOnClickOutside`).
- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.3 (2026-12-14)

- Uninstalling the extension removes the UI patch from Cursor, after Cursor restarts. Before, the patch stayed until `IDE Kit: Remove UI Patch` was run or Cursor was updated.

## 0.2.2 (2026-12-14)

- The description, the README and the first-start prompt say plainly that the patch modifies Cursor's installed files, which Cursor's license does not allow.

## 0.2.1 (2026-12-14)

- The status bar layout no longer orders items of an unrelated third-party extension.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
