# IDE Kit: Evaluate Expression & Debug Console

Evaluate Expression in a window of its own, as in RubyMine and IntelliJ IDEA: several lines, completion, history and a result you can open. Plus scroll buttons for the Debug Console.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/evaluate-expression.png" width="640" alt="Evaluate window with two lines of Ruby and the result opened as a tree"></p>

Stop at a breakpoint, right-click and choose **Evaluate Expression…**, or press Option+F8. A window like the one in RubyMine and IntelliJ IDEA opens with the selected code, or with the expression under the caret. In Cursor it is a view in Run and Debug instead, because Cursor hides such a window behind the editor.

- **Several lines** of code in the colors of your theme, with completion from the running program. Cmd+Enter or **Evaluate** runs them in the frame chosen in the Call Stack; the last line is the result.
- **The result is a tree**: open hashes, lists and objects, see the whole value with **…Inspect**, copy it from the context menu.
- **One line or many**: the arrows in the corner fold the field. Folded, Enter evaluates and the arrow at the end lists earlier expressions; Option+Up and Option+Down go through them in both forms.
- **Shift+Cmd+Enter** adds the expression to Watches.
- Errors show in full, with the class of the exception for Ruby.
- Ruby code you evaluate runs past breakpoints, so one inside the method does not stop the program a second time.
- Works with any debugger that can evaluate expressions. Tested with rdbg (the debug gem) and Node.js.
- The window goes away when the program ends. In editors that cannot open a small window it opens as a tab in a window of its own.

The same extension adds **Scroll to Top** and **Scroll to Bottom** buttons to the Debug Console toolbar. The [keymap](https://github.com/lNewSkyl/ide-kit#keymap) binds them to Cmd+Up and Cmd+Down while the Debug Console has focus.

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/debug-console.png" width="480" alt="Debug Console with scroll to top and bottom buttons"></p>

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

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Evaluate Expression… | `ideKit.debugConsole.evaluate` |
| IDE Kit: Scroll Debug Console to Top | `ideKit.debugConsole.scrollTop` |
| IDE Kit: Scroll Debug Console to Bottom | `ideKit.debugConsole.scrollBottom` |

## Theme colors

Override them under `workbench.colorCustomizations`.

| Color | Description |
| --- | --- |
| `ideKit.evaluateNameForeground` | Names in the result of Evaluate Expression |
| `ideKit.evaluateButtonBackground` | The Evaluate button of the Evaluate window |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"cmd+up","command":"ideKit.debugConsole.scrollTop","when":"inDebugRepl || focusedView == 'workbench.panel.repl.view'"},
  {"key":"cmd+down","command":"ideKit.debugConsole.scrollBottom","when":"inDebugRepl || focusedView == 'workbench.panel.repl.view'"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#evaluate-expression), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
