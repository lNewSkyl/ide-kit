# IDE Kit: Git Blame

Annotate with Git Blame and Select in Git Log from the line number context menu, like in JetBrains IDEs. Uses GitLens.

## Features

`ide-kit.git-blame` · requires GitLens

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/git-blame.png" width="700" alt="Git blame annotations with dates and authors in the gutter"></p>

- **Annotate with Git Blame** and **Close Annotations** in the line number context menu and the Command Palette.
- **Select in Git Log** opens the commit of the current line in GitLens Commit Details (message, author, changed files) and, next to it, the diff of this file in that commit at that line. It works on private repositories without GitLens Pro. The diff opens in one tab that is replaced by the next one; set `ideKit.diff.singleTab` to `false` to open each in its own tab.
- The blame column shows the date and the last name of the author, like in RubyMine, and is no wider than the names in the file need. Point at a date to see the commit message.
- GitLens draws the column instead if you turned on its colors by age or avatars, or wrote your own `gitlens.blame.format`.
- The column can be colored by commit age (setting `ideKit.ui.blameColors` of [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look)).

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Annotate with Git Blame | `ideKit.annotateBlame` |
| IDE Kit: Close Annotations | `ideKit.closeAnnotations` |
| IDE Kit: Select in Git Log | `ideKit.selectInGitLog` |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#git-blame), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
