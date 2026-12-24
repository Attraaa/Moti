import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { prepareDataFolder } from '../electron/dataFolder.ts';

test('the data folder is created once, keeps what is in it and leaves no trace of the write check', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'moti-data-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  prepareDataFolder(data);
  assert.deepEqual(readdirSync(data), ['browser']);
  writeFileSync(path.join(data, 'records.sqlite'), 'kept');
  prepareDataFolder(data);
  assert.deepEqual(readdirSync(data).sort(), ['browser', 'records.sqlite']);
  // Where a folder cannot be made or written, the app must hear about it before it opens.
  assert.throws(() => prepareDataFolder(path.join(data, 'records.sqlite')));
});
