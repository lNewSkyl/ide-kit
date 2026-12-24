# IDE Kit: Rails File Icons

A file icon theme based on Atom Material Icons that gives specs, migrations, controllers, jobs, mailers and other Rails files their own icons by path.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/explorer.png" width="400" alt="Explorer with Rails file icons, a green spec folder and grey excluded folders"></p>

- Icon theme **"IDE Kit (Atom Material Icons)"**. After installing, the extension offers once to switch to it; you can also pick it in `Preferences: File Icon Theme`.
- Specs, migrations, controllers, helpers, mailers, jobs, channels, serializers, services, locales and config files get their own icons by path.
- The theme is generated for each opened project, from the files git knows, so the project has to be a git repository. To rebuild it, run `IDE Kit: Refresh File Icons for Project`.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Refresh File Icons for Project | `ideKit.projectIcons.refresh` |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#rails-file-icons), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
