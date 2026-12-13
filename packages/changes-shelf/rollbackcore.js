const fs = require('fs');
const path = require('path');

async function rollbackFiles({ git, root, list, deleteAdded, remove }) {
  const run = (args) => git(['--literal-pathspecs', ...args]);
  const added = list.filter((f) => f.status === 'A').map((f) => f.path);
  const rest = list.filter((f) => f.status !== 'A');
  if (rest.length) {
    const paths = [...new Set(rest.flatMap((f) => (f.oldPath ? [f.oldPath, f.path] : [f.path])))];
    await run(['restore', '--source=HEAD', '--staged', '--worktree', '--', ...paths]);
  }
  if (!added.length) return;
  await run(['rm', '--cached', '-f', '-r', '--quiet', '--', ...added]);
  if (!deleteAdded) return;
  for (const p of added) {
    const abs = path.join(root, p);
    if (fs.existsSync(abs)) await remove(abs);
  }
}

module.exports = { rollbackFiles };
