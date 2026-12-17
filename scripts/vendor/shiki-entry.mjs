import { createHighlighterCore } from '@shikijs/core';
import { createOnigurumaEngine, loadWasm } from '@shikijs/engine-oniguruma';
import fs from 'node:fs';
import path from 'node:path';
export { createHighlighterCore };
export async function engine(dir) {
  await loadWasm({ data: fs.readFileSync(path.join(dir, 'onig.wasm')) });
  return createOnigurumaEngine();
}
