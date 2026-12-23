# Third-party notices

## Atom Material Icons

The file and folder icons in `extension/icons/` (except `rmrelated-ctrl.svg` and `rmrelated-view.svg`, which are original) come from
[Atom Material Icons](https://github.com/mallowigi/a-file-icon-idea) by Elior "Mallowigi" Boukhobza, used under the MIT License.
They were taken from the plugin's own icon files, whose headers carry the notice below; the headers are left out of the copies here.
Folder icons are recolored.

```
The MIT License (MIT)

Copyright (c) 2015-2025 Elior "Mallowigi" Boukhobza

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Material Icons "translate" glyph

The badge of the IDE Kit: Rails I18n icon uses the "translate" glyph from Google Material Icons (https://github.com/google/material-design-icons), licensed under the Apache License 2.0.


## Shiki and its dependencies

Changes & Shelf and Debug Console bundle [Shiki](https://github.com/shikijs/shiki) 4.6.1 into `media/shiki.js` to color code in the merge window and in the Evaluate window, and ship `media/onig.wasm` from [vscode-oniguruma](https://github.com/microsoft/vscode-oniguruma) 1.7.0. `scripts/vendor-shiki.sh` rebuilds both. The bundled packages are used under the MIT License:

- `@shikijs/core`, `@shikijs/engine-oniguruma`, `@shikijs/primitive`, `@shikijs/types` 4.6.1: Copyright (c) 2021 Pine Wu, Copyright (c) 2023 Anthony Fu
- `@shikijs/vscode-textmate` 10.1.0 and `vscode-oniguruma` 1.7.0: Copyright (c) Microsoft Corporation
- `ccount`, `character-entities-html4`, `character-entities-legacy`, `comma-separated-tokens`, `hast-util-to-html`, `hast-util-whitespace`, `html-void-elements`, `property-information`, `space-separated-tokens`, `stringify-entities`, `zwitch`: Copyright (c) Titus Wormer

```
The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`onig.wasm` contains Oniguruma 6.9.5, used under its BSD license:

```
Oniguruma LICENSE
-----------------

Copyright (c) 2002-2020  K.Kosako  <kkosako0@gmail.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS ``AS IS'' AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE AUTHOR OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
SUCH DAMAGE.
```
