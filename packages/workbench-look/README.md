# IDE Kit: Workbench Look

Optional workbench patch for a JetBrains-like layout: panel actions row, popups next to the cursor, test row highlight, blame colors, hidden breadcrumbs. Every tweak has its own setting. It modifies Cursor's installed files: read the license note before enabling it.

## Features

- **An optional workbench patch** that makes Cursor look closer to a JetBrains IDE.
  - **Read before enabling.** It copies `ide-kit-ui.{js,css}` into Cursor's workbench folder and adds them to `workbench.html`. Cursor's End User License Agreement (section 1.3 "Use Restrictions", shipped as `LICENSE.txt` inside Cursor.app) does not allow modifying the software, so enabling the patch may breach it. The decision and the risk are yours.
  - It is off until you agree: on first start the extension asks, or run `IDE Kit: Apply UI Patch` (it sets `ideKit.uiPatch.enabled`).
  - Cursor may show a "your installation appears to be corrupt" notice, and a Cursor update removes the patch until the next start.
  - Run `IDE Kit: Remove UI Patch` to undo it. Uninstalling the extension also removes the patch, once Cursor restarts.
  - It is not part of the extension packs: install `ide-kit.workbench-look` on its own.
- **What it adds to the other extensions.**
  - Cmd+click on a method declaration opens [Find Usages](https://github.com/lNewSkyl/ide-kit#rails-navigation); a click on a Related gutter icon opens the related file.
  - In the Find in Files and usages popups one click previews a result and a second click opens it.
  - Green rows for test files in the popups, and blame colored by commit age.
- **Settings.** Every tweak can be switched off under `ideKit.ui.*`, and changes apply live:

| Setting | Default | What it does |
| --- | --- | --- |
| `ideKit.ui.blameColors` | on | Color GitLens blame by commit age with the RubyMine palette |
| `ideKit.ui.closeChangePeekOnClickOutside` | on | Close the inline change peek (from a changed-lines marker in the gutter) when you click outside it |
| `ideKit.ui.diffRuler` | on | Draw rulers (the 120 column line) in diffs with the line-number color, so they stay visible over added and removed lines |
| `ideKit.ui.hideBreadcrumbsInRuby` | on | Hide the top breadcrumbs for Ruby files |
| `ideKit.ui.hideBreadcrumbsInViews` | on | Hide the top breadcrumbs for Slim, Haml and ERB |
| `ideKit.ui.hideRubyCodeLens` | on | Hide Ruby LSP "Run \| Run in terminal \| Debug" links above tests; gutter run icons keep working |
| `ideKit.ui.panelActionsRow` | on | Panel actions (filters, run configuration, terminal buttons) on their own row under the panel tabs |
| `ideKit.ui.popupsNearCursor` | on | Popups open next to the click or the status bar item instead of the top of the window |
| `ideKit.ui.sidebarSeparator` | on | A thin line between the side bar and the editor |
| `ideKit.ui.terminalTabsOnTop` | on | Terminals as tabs in the panel actions row, like RubyMine; offers once to turn off Cursor's terminal list on the side |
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

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `ideKit.ui.hideBreadcrumbsInViews` | `true` | Hide the breadcrumbs bar above the editor for Slim, Haml and ERB views (the bottom navigation bar shows the same path). |
| `ideKit.ui.hideBreadcrumbsInRuby` | `true` | Hide the breadcrumbs bar above the editor for Ruby files (the bottom navigation bar shows the same path). |
| `ideKit.ui.panelActionsRow` | `true` | Show panel view actions (filters, run buttons) on their own row under the panel tabs instead of squeezing the tabs. |
| `ideKit.ui.popupsNearCursor` | `true` | Open RubyMine-style popups (usages, related files, branches, navigation bar) next to the click or caret instead of at the top of the window. |
| `ideKit.ui.testRowHighlight` | `true` | Highlight test files with a green background in Find in Files, Search Files and usages popups. |
| `ideKit.ui.blameColors` | `true` | Color GitLens file blame by commit age using the RubyMine annotation palette (needs gitlens.blame.heatmap.enabled with hotColor #000000 and coldColor #ff0000). |
| `ideKit.ui.closeChangePeekOnClickOutside` | `true` | Close the inline change peek (opened from a changed-lines marker in the gutter) when you click outside it, like the JetBrains change popup, instead of only with Escape or its close button. |
| `ideKit.ui.sidebarSeparator` | `true` | Draw a thin line between the side bar and the editor, so views like Changes do not blend into the editor. |
| `ideKit.ui.claudeUsageBars` | `true` | Draw two bars under the IDE Kit: Claude Usage indicator in the status bar, like the RubyMine usage indicator: the 5-hour limit (green, amber from 75%, red from 90%) and the weekly limit (blue). |
| `ideKit.ui.diffRuler` | `true` | Draw the editor rulers (editor.rulers, for example the 120 column line) in diffs with the line-number color, so they stay visible over added and removed line backgrounds. |
| `ideKit.ui.terminalTabsOnTop` | `true` | Show terminals as tabs in the panel actions row, like the RubyMine Terminal tool window. Needs ideKit.ui.panelActionsRow; turn off terminal.integrated.tabs.enabled to hide Cursor's terminal list on the side (the extension offers it once). |
| `ideKit.ui.hideRubyCodeLens` | `true` | Hide the Ruby LSP code lens links (Run \| Run in terminal \| Debug) above tests. The code lens stays enabled so the gutter run icons keep working. |
| `ideKit.uiPatch.enabled` | `false` | Patch the Cursor workbench with the RubyMine-style UI tweaks (panel actions row, popup placement, test rows, blame colors). Copies two files into the Cursor installation; Cursor may then report the installation as corrupted. Requires a restart. |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#workbench-look), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
