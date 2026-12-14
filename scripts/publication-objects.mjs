import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

function readObject(type, name) {
  return execFileSync('git', ['--no-replace-objects', 'cat-file', type, name], { maxBuffer: 16 * 1024 * 1024 });
}

function objectId(type, bytes) {
  return createHash('sha1').update(type + ' ' + bytes.length + '\0').update(bytes).digest('hex');
}

// Rehash only the ancestors of the selected record. Copy every other tree entry
// verbatim, preserving Git's byte order, file modes, non-UTF8 names and subtrees.
// A directory containing only the record disappears with it.
function withoutRecord(tree, [part, ...rest]) {
  const bytes = readObject('tree', tree);
  for (let start = 0; start < bytes.length;) {
    const space = bytes.indexOf(32, start);
    const nul = bytes.indexOf(0, space + 1);
    const end = nul + 21;
    if (space < start || nul <= space || end > bytes.length) throw new Error('Malformed Git tree');
    if (bytes.subarray(space + 1, nul).equals(Buffer.from(part))) {
      const mode = bytes.toString('ascii', start, space);
      if (mode !== (rest.length ? '40000' : '100644')) throw new Error('Unexpected Git mode for ' + part);
      const child = bytes.toString('hex', nul + 1, end);
      const replacement = rest.length ? withoutRecord(child, rest) : null;
      const before = bytes.subarray(0, replacement ? nul + 1 : start);
      const after = bytes.subarray(end);
      const updated = Buffer.concat([before, replacement ? Buffer.from(replacement, 'hex') : Buffer.alloc(0), after]);
      return updated.length ? objectId('tree', updated) : null;
    }
    start = end;
  }
  throw new Error('Release record missing from committed tree: ' + part);
}

export function publicationObjects(args, record) {
  const [commit] = args;
  if (args.length !== 1 || !/^[a-f0-9]{40}$/.test(commit)) throw new Error('Supply one full publication commit SHA');
  const raw = readObject('commit', commit);
  if (objectId('commit', raw) !== commit) throw new Error('Expected a commit object');
  const tree = /^tree ([a-f0-9]{40})\n/.exec(raw.toString())?.[1];
  if (!tree) throw new Error('Missing publication tree');
  const sourceTree = withoutRecord(tree, record.split('/'));
  const read = path => readObject('blob', tree + ':' + path);
  return { commit, tree, sourceTree, read };
}
