# Changelog

## 0.1.0 (unreleased)

- Claude Code limits in the status bar: the 5-hour limit with time to reset, and the weekly limit in the tooltip. With Workbench Look installed, two bars under the text, like the RubyMine usage indicator.
- Three indicator modes, like Indicator display in the RubyMine usage plugin: Percentage bar (default), Icon only and Cake diagram (`ideKit.claudeUsage.display`).
- A compact RubyMine-style tooltip with both limits, their bars and the time to reset.
- Reads the limits with the Claude Code CLI (`claude -p /usage`) every few minutes: no login, no tokens, no setup, and it uses no model tokens.
