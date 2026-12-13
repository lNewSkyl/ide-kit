# RubyMine Views for Cursor

A Cursor / VS Code extension that brings RubyMine look and workflow to Rails projects.

## Features

- RubyMine-like file icons, Slim / Haml / js.erb highlighting, view outline, Haml lint
- Changes view with commit, rollback and diff, Shelf, merge conflict flow
- Git branches popup, Update Project
- Find in Files and Search Files popups with background preview (results reuse one tab)
- Find Usages and Cmd+click navigation for Rails: routes, relations, scopes, constants, columns, partials, FactoryBot traits, i18n keys
- Go to Related / Go to Test, test files highlighted in green
- Bottom navigation bar breadcrumbs
- Trims trailing whitespace on changed lines only
- Optional UI patch for the workbench (panel actions row, popups near the cursor, GitLens blame colors)

## Feature flags

All UI patch tweaks can be switched off in Settings under `rubymineViews.ui.*`:

| Setting | Default | What it does |
| --- | --- | --- |
| `hideBreadcrumbsInViews` | `true` | Hide the top breadcrumbs for Slim, Haml and ERB |
| `hideBreadcrumbsInRuby` | `true` | Hide the top breadcrumbs for Ruby files |
| `panelActionsRow` | `true` | Panel actions on their own row under the tabs |
| `popupsNearCursor` | `true` | Open popups next to the click instead of at the top |
| `testRowHighlight` | `true` | Green rows for test files in search popups |
| `blameColors` | `true` | Color GitLens blame by commit age (RubyMine palette) |

## Build and install

```sh
./scripts/build.sh
cursor --install-extension rubymine-views.vsix --force
```

The UI patch copies `extension/uipatch/rubymine-ui.{js,css}` into Cursor's workbench folder on startup; restart Cursor after the first install. Run `RubyMine Views: Remove UI Patch` to undo it.
