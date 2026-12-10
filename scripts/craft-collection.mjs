import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const craftRoot = fileURLToPath(new URL('../../匠韵炫彩/', import.meta.url));
export const craftCovers = fileURLToPath(new URL('../catalog-assets/craft-covers/', import.meta.url));
export const craftReadings = fileURLToPath(new URL('../catalog-assets/craft-reading/', import.meta.url));
export const hasCraftOriginals = existsSync(craftRoot);
