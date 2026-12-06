import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// These two catalog editions exceed the GitHub connection's per-object upload limit.
export const partSize = 32 * 1024 * 1024;
const editions = new Map([
  ['LP-b26d1d3cc186.pdf', 3],
  ['LP-3bb4e35f392f.pdf', 2],
]);

export function pdfPartNames(filename) {
  return Array.from({length: editions.get(filename) ?? 0},
    (_, i) => filename + '.part' + String(i + 1).padStart(2, '0'));
}

export async function readMultipartPdf(directory, filename, expectedSha256) {
  const names = pdfPartNames(filename);
  if (!names.length) return;
  const parts = await Promise.all(names.map(name => readFile(join(directory, name))));
  const bytes = Buffer.concat(parts);
  if (createHash('sha256').update(bytes).digest('hex') !== expectedSha256) {
    throw Error('Catalog PDF parts differ from the original: ' + filename);
  }
  return bytes;
}
