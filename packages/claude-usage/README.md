# IDE Kit: Claude Usage

Claude Code subscription limits in the status bar, like the RubyMine usage indicator: the 5-hour limit, time to reset and the weekly limit. Reads what Claude Code reports to its status line, with no login and no tokens.

## Features

- **Claude Code limits in the status bar**, like the RubyMine usage indicator: `✳ 42% • 2h 9m` is the 5-hour limit and the time until it resets. The tooltip shows the 5-hour and weekly limits with their reset times; a click opens the usage page on claude.ai.
  - With [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look) installed, two bars sit under the text: the 5-hour limit (green, amber from 75%, red from 90%) and the weekly limit (blue).
- **No login and no tokens.** Claude Code passes its usage limits to its own status line command. Run `IDE Kit: Connect Claude Usage to Claude Code` once: it points `statusLine` in `~/.claude/settings.json` to a small script that saves that input to `~/.claude/ide-kit/usage.json`, and keeps a copy of your settings next to it.
  - If you already have a status line command, it keeps working: the script passes the input on to it.
  - `IDE Kit: Disconnect Claude Usage from Claude Code` restores your previous status line; uninstalling the extension does the same.
- **When the numbers update.** Each time a Claude Code session draws its status line. Between sessions the countdown keeps running, and once a limit resets the indicator shows 0%. Usage from the claude.ai chat shows up with the next Claude Code session.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Connect Claude Usage to Claude Code | `ideKit.claudeUsage.setup` |
| IDE Kit: Disconnect Claude Usage from Claude Code | `ideKit.claudeUsage.disconnect` |
| IDE Kit: Open Claude Usage Page | `ideKit.claudeUsage.openUsage` |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `ideKit.claudeUsage.alignment` | `"right"` | Side of the status bar for the usage indicator. Takes effect after a window reload. |
| `ideKit.claudeUsage.usagePage` | `"https://claude.ai/settings/usage"` | Page opened when you click the usage indicator. |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#claude-usage), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
