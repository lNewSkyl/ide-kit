# IDE Kit: Claude Usage

Claude Code subscription limits in the status bar, like the RubyMine usage indicator: the 5-hour limit, time to reset and the weekly limit. Asks the Claude Code CLI (claude /usage), with no login, no tokens and no setup.

## Features

- **Claude Code limits in the status bar**, like the RubyMine usage indicator: `✳ 42% • 2h 9m` is the 5-hour limit and the time until it resets. The tooltip shows the 5-hour and weekly limits with their reset times; a click refreshes them.
  - With [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look) installed, two bars sit under the text: the 5-hour limit (green, amber from 75%, red from 90%) and the weekly limit (blue).
- **Indicator display** (`ideKit.claudeUsage.display`), like the RubyMine usage plugin:

  | Mode | Status bar |
  | --- | --- |
  | `percentageBar` (default) | `✳ 42% • 2h 9m`: the 5-hour limit and time to reset, with the 5-hour bar (green) and the weekly bar (blue) under it |
  | `iconOnly` | `✳` only; hover for the numbers |
  | `cakeDiagram` | only a pie of the 5-hour limit |

  Switch it with `IDE Kit: Choose Claude Usage Indicator Display…` in the Command Palette, or in Settings by searching for `claudeUsage.display`. The bars and the pie are drawn by [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look); without it Percentage bar shows only the text and Cake diagram a generic pie icon. The tooltip is the same in every mode: both limits with their bars and time to reset.
- **No login, no tokens, no setup.** It asks the Claude Code CLI you are already signed in to: `claude -p /usage`, every 5 minutes while the window is focused (`ideKit.claudeUsage.refreshMinutes`). That command answers in a second or two and uses no model tokens. The numbers are your account's, so usage from the desktop app and claude.ai counts too.
- **Needs** the Claude Code CLI on this machine. If `claude` is not on PATH or in the usual install folders, set `ideKit.claudeUsage.claudePath`.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Refresh Claude Usage | `ideKit.claudeUsage.refresh` |
| IDE Kit: Choose Claude Usage Indicator Display… | `ideKit.claudeUsage.chooseDisplay` |
| IDE Kit: Open Claude Usage Page | `ideKit.claudeUsage.openUsage` |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `ideKit.claudeUsage.alignment` | `"right"` | Side of the status bar for the usage indicator. Takes effect after a window reload. |
| `ideKit.claudeUsage.claudePath` | `""` | Path to the Claude Code CLI. Empty: `claude` on PATH or in the usual install folders (~/.local/bin, /opt/homebrew/bin, /usr/local/bin). |
| `ideKit.claudeUsage.display` | `"percentageBar"` | How the usage indicator looks in the status bar, like Indicator display in the RubyMine usage plugin. The tooltip always shows both limits. |
| `ideKit.claudeUsage.refreshMinutes` | `5` | How often to read the limits from Claude Code, in minutes, while the window is focused. Each read runs `claude -p /usage`, which takes a second or two and uses no tokens. |
| `ideKit.claudeUsage.usagePage` | `"https://claude.ai/settings/usage"` | Page opened when you click the usage indicator. |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#claude-usage), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
