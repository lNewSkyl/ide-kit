# IDE Kit: Workbench Look

Optional workbench patch for a JetBrains-like layout: panel actions row, popups next to the cursor, test row highlight, blame colors, hidden breadcrumbs. Every tweak has its own setting. It modifies the installed files of the editor: read the license note before enabling it.

## Features

- **An optional workbench patch** that makes the editor look closer to a JetBrains IDE.
  - **Read before enabling.** It copies `ide-kit-ui.{js,css}` into the workbench folder of the editor and adds them to `workbench.html`. The license of your editor may not allow that: Cursor's, for one, forbids modifying the software (section 1.3 "Use Restrictions", shipped as `LICENSE.txt` inside Cursor.app). The decision and the risk are yours.
  - It is off until you agree: on first start the extension asks, or run `IDE Kit: Apply UI Patch` (it sets `ideKit.uiPatch.enabled`).
  - The editor may show a "your installation appears to be corrupt" notice, and its update removes the patch until the next start.
  - Run `IDE Kit: Remove UI Patch` to undo it. Uninstalling the extension also removes the patch: press Restart Extensions, then restart the editor.
  - It is not part of the extension packs: install `ide-kit.workbench-look` on its own.
- **What it adds to the other extensions.**
  - Cmd+click on a method declaration opens [Find Usages](https://github.com/lNewSkyl/ide-kit#rails-navigation); a click on a Related gutter icon opens the related file.
  - When a word has several declarations, only the popup of [Rails Navigation](https://github.com/lNewSkyl/ide-kit#rails-navigation) opens, not the editor's own list over it. For that the extension sets `editor.gotoLocation.multipleDefinitions` to `goto`, unless you have chosen a value yourself, and takes it back when the patch is removed.
  - Green rows for test files in the popups.
  - The [Git Branches](https://github.com/lNewSkyl/ide-kit#git-branches) widget can move to the top left of the window, in the title bar, like RubyMine.
  - In the branches popup the ↓ (to pull) and ↑ (to push) arrows are blue and green, like in JetBrains IDEs, and so are the arrows on the branch button.
  - The indicator of the separate [Claude Usage](https://github.com/lNewSkyl/cursor-claude-usage) extension is drawn in color.
- **Settings.** Every tweak can be switched off under `ideKit.ui.*`, and changes apply live:

| Setting | Default | What it does |
| --- | --- | --- |
| `ideKit.ui.blameColors` | on | Color the blame column that GitLens draws with the RubyMine palette. The column of [Git Blame](https://github.com/lNewSkyl/ide-kit#git-blame) needs no patch for it |
| `ideKit.ui.selectionOverDiff` | on | Draw the text selection above the backgrounds of changed lines, which the editor otherwise draws over it |
| `ideKit.ui.branchesInTitleBar` | off | Show the Git Branches widget at the top left of the window, in the title bar, like RubyMine, instead of in the status bar |
| `ideKit.ui.claudeUsageBars` | on | Draw the indicator of the separate [Claude Usage](https://github.com/lNewSkyl/cursor-claude-usage) extension in color: bars under the text, or a colored pie |
| `ideKit.ui.closeChangePeekOnClickOutside` | on | Close the inline change peek (from a changed-lines marker in the gutter) when you click outside it |
| `ideKit.ui.diffRuler` | on | Draw rulers (the 120 column line) in diffs with the line-number color, so they stay visible over added and removed lines |
| `ideKit.ui.hideBreadcrumbsInRuby` | on | Hide the top breadcrumbs for Ruby files |
| `ideKit.ui.hideBreadcrumbsInViews` | on | Hide the top breadcrumbs for Slim, Haml and ERB |
| `ideKit.ui.hideRubyCodeLens` | on | Hide Ruby LSP "Run \| Run in terminal \| Debug" links above tests; gutter run icons keep working |
| `ideKit.ui.panelActionsRow` | on | Panel actions (filters, run configuration, terminal buttons) on their own row under the panel tabs |
| `ideKit.ui.popupsNearCursor` | on | Popups open next to the click or the status bar item instead of the top of the window |
| `ideKit.ui.sidebarSeparator` | on | A thin line between the side bar and the editor |
| `ideKit.ui.terminalTabsOnTop` | on | Terminals as tabs in the panel actions row, like RubyMine, instead of the editor's own terminal list on the side (it is turned off with `terminal.integrated.tabs.enabled`, unless you have set that yourself) |
| `ideKit.ui.testRowHighlight` | on | Green rows for test files in Find in Files, Search Files and usages |

- **Other tweaks.**
  - The selected row in popups is styled.
  - The merge editor gets arrows.
  - Double-clicking a tab toggles zen mode (maximized editor).
  - The status bar uses a RubyMine-like layout.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Apply UI Patch | `ideKit.uiPatch.apply` |
| IDE Kit: Remove UI Patch | `ideKit.uiPatch.remove` |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#workbench-look), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
