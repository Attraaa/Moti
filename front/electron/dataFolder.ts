import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Creates the folder Moti keeps everything in, and fails where it cannot write: Windows tells only when a file is made. */
export function prepareDataFolder(directory: string) {
  mkdirSync(path.join(directory, 'browser'), { recursive: true });
  const check = path.join(directory, 'write-check');
  writeFileSync(check, '');
  rmSync(check);
}
