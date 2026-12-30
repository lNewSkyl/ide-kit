<p align="center"><img src="logo/icon-256.png" width="128" alt="IDE Kit logo"></p>

# IDE Kit

Small extensions for Cursor and VS Code, for developers moving from RubyMine, IntelliJ IDEA, PyCharm, WebStorm and other JetBrains IDEs. Each one brings back a single JetBrains habit: the branches popup, the Changes view and Shelf, Search Files, Find in Files, the navigation bar and more. Rails developers get Rails-aware navigation, Slim / Haml support, i18n and file icons on top.

Built and tested on macOS, in Cursor and in VS Code.

<p align="center"><img src="docs/screenshots/hero.png" alt="VS Code with IDE Kit: Rails file icons, test folders and the navigation bar"></p>

The pictures here show VS Code with the [recommended settings](#recommended-setup) and without the optional [Workbench Look](#workbench-look).

> This is an independent project. It is not affiliated with, endorsed or sponsored by JetBrains s.r.o., Anysphere, Inc. or Microsoft Corporation. JetBrains, IntelliJ IDEA, RubyMine, PyCharm and WebStorm are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.; Visual Studio Code is a trademark of Microsoft Corporation. The names are used only to describe compatibility and the workflow these extensions imitate.

## Contents

- [Extensions](#extensions)
  - [Changes & Shelf](#changes--shelf)
  - [Evaluate Expression](#evaluate-expression)
  - [Find in Files](#find-in-files)
  - [Git Blame](#git-blame)
  - [Git Branches](#git-branches)
  - [Navigation Bar](#navigation-bar)
  - [Rails File Icons](#rails-file-icons)
  - [Rails I18n](#rails-i18n)
  - [Rails Navigation](#rails-navigation)
  - [Search Files](#search-files)
  - [Slim, Haml & js.erb](#slim-haml--jserb)
  - [Test Folders](#test-folders)
  - [Workbench Look](#workbench-look)
- [Extension packs](#extension-packs)
- [Recommended setup](#recommended-setup)
- [Keymap](#keymap)
- [Install](#install)
- [Build from source](#build-from-source)
- [Releasing](#releasing)
- [License](#license)

## Extensions

Every extension works on its own: install only the ones you want. A few of them cooperate when both are installed, as noted in their sections.

Shortcuts named below are those of the [keymap](#keymap), which you add yourself: an extension does not take keys from your editor. Only Option+F8 for Evaluate Expression and the keys inside the lists and windows of the extensions work right away.

| Extension | ID | What it adds | For |
| --- | --- | --- | --- |
| [Changes & Shelf](#changes--shelf) | `ide-kit.changes-shelf` | Changes view with commit and rollback, Shelf, merge conflict flow with a JetBrains-style merge window, whitespace trim on changed lines | everyone |
| [Evaluate Expression](#evaluate-expression) | `ide-kit.debug-console` | The Evaluate window of JetBrains IDEs for any debugger, debugging of a whole Procfile, and Scroll to Top / Bottom buttons in the Debug Console | everyone |
| [Find in Files](#find-in-files) | `ide-kit.find-in-files` | Find in Files popup with live preview | everyone |
| [Git Blame](#git-blame) | `ide-kit.git-blame` | Annotate with Git Blame and Select in Git Log from the line number menu | everyone, needs GitLens |
| [Git Branches](#git-branches) | `ide-kit.git-branches` | Branches popup in the status bar (or the title bar), Push, Update Project | everyone |
| [Navigation Bar](#navigation-bar) | `ide-kit.navigation-bar` | Path and symbol breadcrumbs in the status bar with a Navigate to popup | everyone |
| [Rails File Icons](#rails-file-icons) | `ide-kit.rails-icons` | Icon theme with icons by Rails path conventions | Rails |
| [Rails I18n](#rails-i18n) | `ide-kit.rails-i18n` | Hover, go to and edit translations of i18n keys | Rails |
| [Rails Navigation](#rails-navigation) | `ide-kit.rails-navigation` | Rails-aware Cmd+click, Find Usages, Go to Related / Test | Rails |
| [Search Files](#search-files) | `ide-kit.search-files` | Search Files popup (Shift Shift) with preview | everyone |
| [Slim, Haml & js.erb](#slim-haml--jserb) | `ide-kit.slim-haml` | Ruby highlighting in Haml and js.erb, view outline, haml-lint | Rails |
| [Test Folders](#test-folders) | `ide-kit.test-folders` | Test sources in green, excluded folders in grey, with their own VCS colors | everyone |
| [Workbench Look](#workbench-look) | `ide-kit.workbench-look` | Optional JetBrains-like workbench patch with a setting per tweak; modifies the editor's files, not in the packs | everyone |

### Changes & Shelf

`ide-kit.changes-shelf`

<p align="center"><img src="docs/screenshots/changes.png" width="640" alt="Changes view with change lists, unversioned files and the commit box"></p>

- **Changes view.** A JetBrains-style tree in Source Control: inside a folder its subfolders come first, then its files, and folders without files of their own are joined into one path. It has:
  - a commit message box (Cmd+K focuses it);
  - rollback and diff; diffs open in one tab that is replaced as you go from file to file, like in JetBrains IDEs (set `ideKit.diff.singleTab` to `false` to open each in its own tab; it applies to diffs from Git Branches and Git Blame too);
  - Add to VCS for a file, a folder or the whole Unversioned Files group;
  - delete with the Delete key;
  - Commit and Push, through [Git Branches](#git-branches) when it is installed.

  The editor has a list of its own, also called Changes, at the top of Source Control. Ours is below it and closed at first: click its title to open it. In the `...` menu of Source Control it is called Changes (IDE Kit); to keep only ours, untick the other Changes there.
- **Shelf.** Shelve and unshelve changes, with a recycle bin. The menu of a shelf or a file in it, like in JetBrains IDEs:
  - Unshelve (Shift+Cmd+U) and Restore for a recycled shelf;
  - Show Diff (Cmd+D), Show Diff in a New Window, Compare with Local; on a whole shelf they open one multi-file diff with all its files;
  - Create Patch…, Copy as Patch to Clipboard and Import Patches…, in the git patch format;
  - Rename… (F2) and Delete… (Delete): a shelf goes to Recycled first, and only Delete on a recycled shelf removes it for good.
- **Merge conflicts.** A RubyMine-like resolve flow for merge, rebase, cherry-pick, revert and shelf conflicts, with continue and abort. [Git Branches](#git-branches) uses it when both are installed.
- **Merge window.** Conflicts open in a JetBrains-style window: Yours, Result and Theirs side by side, joined by colored bands.
  - → or ← takes a change into the Result, × ignores it; in a conflict, taking both sides puts them one after another;
  - Accept Yours and Accept Theirs keep one side for the whole file;
  - Apply Non-Conflicting takes every change that has no conflict;
  - Prev and Next (F7, Shift+F7) jump between changes;
  - the Result can be edited by hand, with its own Undo (Cmd+Z);
  - code is colored with the editor's grammars and theme, through a bundled [Shiki](https://github.com/shikijs/shiki);
  - set `ideKit.changes.mergeEditor` to `cursor` to use the merge editor built into the editor.

<p align="center"><img src="docs/screenshots/merge.png" width="760" alt="Merge window with Yours, Result and Theirs side by side and arrows on each change"></p>

- **Trailing whitespace** is trimmed on save, only on the lines you changed.

### Evaluate Expression

`ide-kit.debug-console`

<p align="center"><img src="docs/screenshots/evaluate-expression.png" width="640" alt="Evaluate window with two lines of Ruby and the result opened as a tree"></p>

Stop at a breakpoint, right-click and choose **Evaluate Expression…**, or press Option+F8. A window like the one in RubyMine and IntelliJ IDEA opens with the selected code, or with the expression under the caret. In Cursor it is a view in Run and Debug instead, because Cursor hides such a window behind the editor.

- **Several lines** of code in the colors of your theme, with completion from the running program. Cmd+Enter or **Evaluate** runs them in the frame chosen in the Call Stack; the last line is the result.
- **The result is a tree**: open hashes, lists and objects, see the whole value with **…Inspect**, copy it from the context menu.
- **One line or many**: the arrows in the corner fold the field. Folded, Enter evaluates and the arrow at the end lists earlier expressions; Option+Up and Option+Down go through them in both forms.
- **Shift+Cmd+Enter** adds the expression to Watches.
- Errors show in full, with the class of the exception for Ruby.
- Ruby code you evaluate runs past breakpoints, so one inside the method does not stop the program a second time.
- Works with any debugger that can evaluate expressions. Tested with rdbg (the debug gem) and Node.js.
- The window goes away when the program ends. In editors that cannot open a small window it opens as a tab in a window of its own.

The same extension adds **Scroll to Top** and **Scroll to Bottom** buttons to the Debug Console toolbar. The [keymap](#keymap) binds them to Cmd+Up and Cmd+Down while the Debug Console has focus.

<p align="center"><img src="docs/screenshots/debug-console.png" width="700" alt="Debug Console with scroll to top and bottom buttons"></p>

The same extension **debugs a whole Procfile**. With this in `launch.json` one start brings up everything overmind runs, with breakpoints in Rails, Sidekiq and the other Ruby processes at once:

```json
{
  "type": "procfile",
  "name": "Development",
  "request": "launch",
  "command": "bundle exec overmind start",
  "debug": ["web", "sidekiq"]
}
```

`debug` lists the names from the Procfile whose Ruby processes get a debugger; without it all of them do. All output goes to the Debug Console, where Cmd+click opens the files Rails names. Each process has its own line in the Call Stack, and **Stop** ends everything. `cwd` and `env` are optional. The `debug` gem has to be installed for your Ruby, not listed in the Gemfile. Tested with overmind. macOS and Linux.

The same extension **stops what debugging started** when the editor closes, reloads or crashes, so a server left at a breakpoint does not keep its port. Programs you attached to are left alone. Turn it off with `ideKit.debugConsole.stopServersOnExit`. macOS and Linux.

### Find in Files

`ide-kit.find-in-files`

<p align="center"><img src="docs/screenshots/find-in-files.png" alt="Find in Files popup with matches and a live preview"></p>

- **Find in Files** (Cmd+Shift+F); in the selected folder when the explorer has focus.
- Match case, words and regex toggles.
- Results are sorted by file path, as in RubyMine, with the current file on top; in a Rails app this puts `spec/` after `app/`, `config/`, `db/` and `lib/`.
- It shows up to 500 results and skips what is rarely searched: files ignored by git, `log`, `tmp`, `coverage`, `node_modules`, `vendor/bundle`, built assets and `*.lock`.
- Results [preview the same way as Search Files](#search-files): one reusable tab, Escape returns.

### Git Blame

`ide-kit.git-blame` · requires GitLens

<p align="center"><img src="docs/screenshots/git-blame.png" width="700" alt="Git blame annotations with dates and authors in the gutter"></p>

- **Annotate with Git Blame** and **Close Annotations** in the line number context menu and the Command Palette.
- **Select in Git Log** opens the commit of the current line in GitLens Commit Details (message, author, changed files) and, next to it, the diff of this file in that commit at that line. It works on private repositories without GitLens Pro. The diff opens in one tab that is replaced by the next one; set `ideKit.diff.singleTab` to `false` to open each in its own tab.
- The blame column shows the date and the last name of the author, like in RubyMine, and is no wider than the names in the file need. Point at a date to see the commit message.
- GitLens draws the column instead if you turned on its colors by age or avatars, or wrote your own `gitlens.blame.format`.
- The column is colored by commit age, newest to oldest, like in RubyMine. Set `ideKit.blame.colors` to `false` for a plain one.

### Git Branches

`ide-kit.git-branches`

<p align="center"><img src="docs/screenshots/git-branches.png" width="600" alt="Git Branches popup with actions, recent, local and remote branches"></p>

- **Branches popup.** It opens from the branch in the status bar, or at the top left of the window with the `ideKit.ui.branchesInTitleBar` setting of [Workbench Look](#workbench-look), and lists recent, local and remote branches. It supports:
  - Smart Checkout;
  - new branch (name and a Checkout branch toggle in one step), rename and compare;
  - merge and rebase, including checkout and rebase onto the current branch;
  - pull with merge or rebase, and push;
  - delete, which recognizes squash-merged branches.
  - how far each branch is from its remote, next to its name: ↓ for commits to pull, ↑ for commits to push. The branch button shows the same arrows for the current branch.
- **Push** (Cmd+Shift+K) opens a **Push Commits** tab, like the JetBrains push dialog:
  - the commits that will go out on the left, and the files of the branch or of the selected commit on the right, with their icons;
  - double click a file to see its diff; diffs open in one tab that is replaced as you go from file to file (set `ideKit.diff.singleTab` to `false` to open each in its own tab);
  - **Push** (Cmd+Enter), or **Force Push (with lease)** from the arrow next to it, with an optional **Push tags**;
  - a warning when the remote branch has commits this one does not, for example after an amend.
- **Update Project** (Cmd+T).
- Conflicts open in the resolver of [Changes & Shelf](#changes--shelf) when it is installed, otherwise in Source Control.
- Reading git status never takes the index lock, so a checkout or commit you start at the same moment does not fail with `index.lock: File exists`. The same goes for Changes & Shelf, Git Blame and Test Folders.

### Navigation Bar

`ide-kit.navigation-bar`

- Breadcrumbs of the current file and symbol sit in the status bar.
- Clicking them opens a "Navigate to" popup with every folder, the file and the symbols of the path: a symbol jumps to its code, a folder or the file is revealed in the explorer.
- To hide the path the editor shows above the code, set `breadcrumbs.enabled` to `false`.

### Rails File Icons

`ide-kit.rails-icons`

<p align="center"><img src="docs/screenshots/explorer.png" width="400" alt="Explorer with Rails file icons, a green spec folder and grey excluded folders"></p>

- Icon theme **"IDE Kit (Atom Material Icons)"**. After installing, the extension offers once to switch to it; you can also pick it in `Preferences: File Icon Theme`.
- Specs, migrations, controllers, helpers, mailers, jobs, channels, serializers, services, locales and config files get their own icons by path.
- The theme is generated for each opened project, from the files git knows, so the project has to be a git repository. To rebuild it, run `IDE Kit: Refresh File Icons for Project`.

### Rails I18n

`ide-kit.rails-i18n`

<p align="center"><img src="docs/screenshots/haml-i18n.png" width="700" alt="Haml view where translation keys are shown as their English text"></p>

- Keys show as their English text right in the code; point at one to see the full key, the text and its file.
- Go to definition jumps to the key in `config/locales`.
- Cmd+click a key in a locale file, in any language, to go where it is used. Several places open as a list: the editor's own, or a popup with [Workbench Look](#workbench-look) and [Rails Navigation](#rails-navigation). Lazy keys (`t('.title')`), `scope:` and plurals count too; keys built at run time, like `t("state.#{name}")`, are listed when nothing names the key directly.
- Create or edit a translation from the editor context menu, or turn the selected text into one. Keys without a translation are marked.
- Texts, hints and new translations work with the English locale (`en`) only. It reads the locale files with your project's Ruby, so Ruby has to be installed.

### Rails Navigation

`ide-kit.rails-navigation` · works best with Ruby LSP

<p align="center"><img src="docs/screenshots/usages.png" width="600" alt="Find Usages popup for a model method"></p>

- **Cmd+click that understands Rails.**
  - Routes helpers (`*_path`, `*_url`) jump to `config/routes.rb`.
  - Relations (`has_many :authors, class_name: 'User'`, `through:`, `source:`) jump to the model class.
  - Constants resolve to the class in the Rails autoload path.
  - It also handles methods, columns, partials, FactoryBot factories and traits, i18n keys and gem methods.
  - Cmd+click on a declaration shows its usages without waiting for other extensions: in the editor's own list, or in the Find Usages popup with [Workbench Look](#workbench-look).
- **Choose Declaration popup.** When a method has several definitions, the one on the receiver's model wins: `Order.paid(...).recent`, `orders.paid`, `current_user.admin?`. Otherwise a RubyMine-style list opens.
- **Find Usages** (Alt+F7).
  - Results are grouped by file, line and code, with test files after the app code.
  - Usages of a scope or class method are limited to its own model: calls on other models with the same method name are skipped.
- **Go to Related** (Ctrl+Cmd+Up) and **Go to Test** (Cmd+Shift+T) for RSpec and Minitest, with a small arrow at the end of the line that links an action and its view: Cmd+click it, or point at the line and click the file in the popup. The arrow is an inlay hint, so `editor.inlayHints.enabled` has to stay on. With [Workbench Look](#workbench-look) it is an icon next to the line number, as in RubyMine, and opens with a plain click.
- **RSpec from the editor**, also without the `ruby-lsp-rspec` gem: run and debug a file, a group or one example, with failures next to the line. Add `"rubyLsp.featureFlags": { "fullTestDiscovery": false }` to your settings, or Ruby LSP shows its own button, which starts Minitest.
- **Color for Rails calls.** Set `ideKit.railsCalls.color`, for example to `#61afef`, and `before_action`, `has_many`, `describe` or `link_to` stand out from your own methods.
- The popups preview the same way as [Search Files](#search-files).

### Search Files

`ide-kit.search-files`

<p align="center"><img src="docs/screenshots/search-files.png" width="600" alt="Search Files popup with files and their icons"></p>

- **Search Files** (Shift Shift). Each file shows its icon from the current file icon theme; themes that draw icons with a font, like Seti, get a plain file icon.
- Results come in the order of JetBrains IDEs: how well the name fits, then the alphabet. Of files with the same name, those next to the current file go first, and code goes before tests.
- Its popup, like those of [Find in Files](#find-in-files) and [Rails Navigation](#rails-navigation), behaves the JetBrains way:
  - one click or the arrow keys preview the result in the background, and a second click or Enter opens it;
  - previews reuse one tab and never evict your open tabs;
  - clicking into the previewed file keeps you there;
  - Escape, or a click anywhere else, returns to where you started.

### Slim, Haml & js.erb

`ide-kit.slim-haml`

<p align="center"><img src="docs/screenshots/slim-i18n.png" width="700" alt="Slim view with syntax highlighting, translated i18n keys and an arrow to the controller action"></p>

- Ruby highlighting inside Haml filters and `.js.erb`, with template locals colored.
- A view outline for Slim and Haml.
- haml-lint diagnostics in projects with a `.haml-lint.yml`; it runs through `bundle exec`.

### Test Folders

`ide-kit.test-folders`

<p align="center"><img src="docs/screenshots/explorer.png" width="400" alt="Explorer with a green spec folder and grey log and tmp folders"></p>

- Test sources are green and excluded folders grey in the explorer and tabs, like test roots in JetBrains IDEs.
- Modified, added and deleted test files get their own colors.
- Changes color the files, not the folders above them, as in JetBrains IDEs. Turn on `ideKit.testFolders.changedFolders` to color the folders too.
- It draws the git colors and letters of all files, so it turns off the built-in ones (`git.decorations.enabled`) by default.
- The color of a name means git or a test folder and nothing else, so names are not colored by errors and warnings inside the file. Set `problems.decorations.enabled` to `true` to have that back.
- Folders come from the `ideKit.testFolders.folders` setting: each entry has a `path` relative to the workspace root and a `kind`, `test` or `excluded`.
  - By default `spec`, `test` and `features` are test folders, and `log`, `tmp`, `coverage`, `node_modules`, `.bundle`, `public/packs*`, `public/system` and `vendor/bundle|cache` are excluded.
  - Until you set it, an existing `folder-path-color.folders` list is used instead (`custom1` = test, `custom2` = excluded).

### Workbench Look

`ide-kit.workbench-look`

- **An optional workbench patch** that makes the editor look closer to a JetBrains IDE.
  - **Read before enabling.** It copies `ide-kit-ui.{js,css}` into the workbench folder of the editor and adds them to `workbench.html`. The license of your editor may not allow that: Cursor's, for one, forbids modifying the software (section 1.3 "Use Restrictions", shipped as `LICENSE.txt` inside Cursor.app). The decision and the risk are yours.
  - It is off until you agree: on first start the extension asks, or run `IDE Kit: Apply UI Patch` (it sets `ideKit.uiPatch.enabled`).
  - The editor may show a "your installation appears to be corrupt" notice, and its update removes the patch until the next start.
  - Run `IDE Kit: Remove UI Patch` to undo it. Uninstalling the extension also removes the patch: press Restart Extensions, then restart the editor.
  - It is not part of the extension packs: install `ide-kit.workbench-look` on its own.
- **What it adds to the other extensions.**
  - Cmd+click on a method declaration opens [Find Usages](#rails-navigation); a click on a Related gutter icon opens the related file.
  - When a word has several declarations, only the popup of [Rails Navigation](#rails-navigation) opens, not the editor's own list over it. For that the extension sets `editor.gotoLocation.multipleDefinitions` to `goto`, unless you have chosen a value yourself, and takes it back when the patch is removed.
  - Green rows for test files in the popups.
  - The [Git Branches](#git-branches) widget can move to the top left of the window, in the title bar, like RubyMine.
  - In the branches popup the ↓ (to pull) and ↑ (to push) arrows are blue and green, like in JetBrains IDEs, and so are the arrows on the branch button.
  - The indicator of the separate [Claude Usage](https://github.com/lNewSkyl/cursor-claude-usage) extension is drawn in color.
- **Settings.** Every tweak can be switched off under `ideKit.ui.*`, and changes apply live:

| Setting | Default | What it does |
| --- | --- | --- |
| `ideKit.ui.blameColors` | on | Color the blame column that GitLens draws with the RubyMine palette. The column of [Git Blame](#git-blame) needs no patch for it |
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

## Extension packs

| Pack | ID | Installs |
| --- | --- | --- |
| IDE Kit | `ide-kit.ide-kit` | Changes & Shelf, Evaluate Expression, Find in Files, Git Blame, Git Branches, Navigation Bar, Search Files, Test Folders, plus GitLens and Git Graph |
| IDE Kit for Rails | `ide-kit.ide-kit-rails` | The IDE Kit pack, plus Rails File Icons, Rails I18n, Rails Navigation, Slim, Haml & js.erb, Ruby LSP and the Haml and Slim language extensions |

## Recommended setup

1. Install [GitLens](https://open-vsx.org/extension/eamodio/gitlens) and [Git Graph](https://open-vsx.org/extension/mhutchie/git-graph), and for Rails [Ruby LSP](https://open-vsx.org/extension/Shopify/ruby-lsp), [Haml](https://open-vsx.org/extension/karunamurti/haml) and [Slim](https://open-vsx.org/extension/sianglim/slim); the packs do this for you.
2. Optional extensions used by the settings below:
   - [One Dark Pro](https://open-vsx.org/extension/zhuangtongfa/material-theme), the base theme for the RubyMine-like colors;
   - [Highlight](https://open-vsx.org/extension/fabiospampinato/vscode-highlight), which colors Rails DSL keywords (`has_many`, `before_action`, `validates`…);
   - [Bookmarks](https://open-vsx.org/extension/alefragnani/Bookmarks), used by F3 in the [keymap](#keymap).
3. Merge [`docs/recommended-settings.jsonc`](docs/recommended-settings.jsonc) into your user `settings.json`. It is grouped by topic:
   - look and fonts: One Dark Pro with RubyMine Darcula colors for git status, the gutter, diffs, the merge editor, brackets and Ruby syntax;
   - tabs; a double-click on a tab maximizes the editor with [Workbench Look](#workbench-look);
   - explorer, breadcrumbs and editor behavior;
   - navigation and Ruby LSP test discovery, so run icons sit in the gutter instead of "Run | Run in terminal | Debug" lines above every test;
   - Rails file associations and search excludes;
   - version control, the merge editor and GitLens blame in JetBrains style.
4. Optionally copy [`docs/keybindings.json`](docs/keybindings.json) into your user `keybindings.json` for the [JetBrains keymap](#keymap).
5. For run configurations like in RubyMine (Ctrl+R / Ctrl+D), copy [`docs/launch.example.json`](docs/launch.example.json) into your project's `.vscode/launch.json`: Rails server, RSpec for the current file or line, and attaching to a debugger in Docker. It uses the [rdbg](https://open-vsx.org/extension/KoichiSasada/vscode-rdbg) debugger.

## Keymap

[`docs/keybindings.json`](docs/keybindings.json) is a RubyMine (macOS) keymap:

| Keys | Action | Extension |
| --- | --- | --- |
| Shift Shift | Search Files | [Search Files](#search-files) |
| Cmd+Shift+F | Find in Files (in the selected folder when the explorer has focus) | [Find in Files](#find-in-files) |
| Alt+F7 | Find Usages | [Rails Navigation](#rails-navigation) |
| Cmd+click | Rails-aware go to declaration / usages | [Rails Navigation](#rails-navigation) |
| Ctrl+Cmd+Up / Cmd+Shift+T | Go to Related / Go to Test | [Rails Navigation](#rails-navigation) |
| Cmd+K | Commit | [Changes & Shelf](#changes--shelf) |
| Cmd+Shift+K / Cmd+T | Push / Update Project | [Git Branches](#git-branches) |
| Alt+F8 while debugging | Evaluate Expression (set by the extension itself) | [Evaluate Expression](#evaluate-expression) |
| Cmd+Up / Cmd+Down in the Debug Console | Scroll to top / bottom | [Evaluate Expression](#evaluate-expression) |
| Cmd+2 / Cmd+3 / Cmd+4 / Cmd+5 | Changes / Debug / Terminal / side panel | |
| Cmd+6 | Git log graph ([Git Graph](https://open-vsx.org/extension/mhutchie/git-graph); the GitLens graph needs GitLens Pro on private repositories) | |
| Ctrl+R / Ctrl+D | Run / Debug | |
| Ctrl+Shift+R / Ctrl+Shift+D | Run / debug test at cursor | |
| Cmd+Shift+C / Alt+Cmd+Shift+C | Copy relative / absolute path | |
| F3 / Cmd+F3 | Toggle bookmark / list bookmarks | |
| Cmd+F1 | Select file in the explorer | |

## Install

**Cursor** and other editors that use [Open VSX](https://open-vsx.org/namespace/ide-kit): all extensions are there. Search for `ide-kit` in the Extensions view (Cmd+Shift+X), or install from the terminal:

```sh
cursor --install-extension ide-kit.ide-kit-rails
```

- [IDE Kit](https://open-vsx.org/extension/ide-kit/ide-kit) and [IDE Kit for Rails](https://open-vsx.org/extension/ide-kit/ide-kit-rails) install a whole set at once; see [Extension packs](#extension-packs).
- [Workbench Look](https://open-vsx.org/extension/ide-kit/workbench-look) is not in the packs. [Read about it](#workbench-look) before installing.

**VS Code**: the extensions are in the [VS Code Marketplace](https://marketplace.visualstudio.com/publishers/ide-kit). Search for `IDE Kit` in the Extensions view. Many have a longer ID there, such as `ide-kit.ide-kit-git-branches`, because the short names were taken. Find in Files and the two packs are not there yet.

Every release also attaches its `.vsix` to [GitHub Releases](https://github.com/lNewSkyl/ide-kit/releases), for `cursor --install-extension <file>.vsix`.

Restart the editor after installing Rails File Icons or Workbench Look: the first start generates the project icons and applies the patch, the second shows them.

## Build from source

```sh
./scripts/build.sh
for f in $(ls dist/*.vsix | grep -v 'ide-kit\.ide-kit') dist/ide-kit.ide-kit-0*.vsix dist/ide-kit.ide-kit-rails-*.vsix; do cursor --install-extension "$f" --force; done
```

`node scripts/check.js` checks the built files: what the READMEs say against the manifests, the links, and that every extension starts. A release runs it before publishing.

`scripts/build.sh` builds one `.vsix` per folder in `packages/` into `dist/`, copying the modules from `shared/` into each. Install the packs last, after the extensions they list. Restart Cursor afterwards: the first start applies the workbench patch and generates the project icons, the second shows them.

## Releasing

Every package has its own version and `CHANGELOG.md`. To release one:

1. Bump `version` in `packages/<package>/package.json` and add a `## <version> (<date>)` entry to its `CHANGELOG.md`.
2. Commit, then tag and push: `git tag -a rails-navigation-v0.2.5 -m "rails-navigation 0.2.5" && git push origin main rails-navigation-v0.2.5`. GitHub starts no workflow for a push of more than three tags, so push at most three at a time.

The tag starts the [Release workflow](.github/workflows/release.yml). It checks that the tag matches the version, builds the `.vsix`, attaches it to a GitHub release with the changelog entry as notes, and publishes it to Open VSX through [trusted publishing](https://github.com/eclipse/openvsx/wiki/Trusted-Publishing), without an access token, and to the VS Code Marketplace the same way. Release a pack after the extensions it lists.

The workflow can also be started by hand from the Actions tab for a package whose tag already exists, with or without publishing to Open VSX.

## License

MIT, see [LICENSE](LICENSE). The bundled icons are from Atom Material Icons (MIT). The merge window of Changes & Shelf colors code with a bundled [Shiki](https://github.com/shikijs/shiki) (MIT) and Oniguruma (BSD). Their notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
