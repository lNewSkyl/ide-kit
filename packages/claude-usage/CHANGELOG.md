# Changelog

## 0.1.0 (unreleased)

- Claude Code limits in the status bar: the 5-hour limit with time to reset, and the weekly limit in the tooltip. With Workbench Look installed, two bars under the text, like the RubyMine usage indicator.
- Reads the limits with the Claude Code CLI (`claude -p /usage`) every few minutes: no login, no tokens, no setup, and it uses no model tokens.
