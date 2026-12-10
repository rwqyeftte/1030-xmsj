import {defineConfig} from 'vite';

import {hasCraftOriginals} from './scripts/craft-collection.mjs';
import {readerApiPlugin} from './scripts/reader-api.mjs';
import {localImageFilesPlugin} from './scripts/local-image-files.mjs';
import {localPaperFilesPlugin} from './scripts/local-paper-files.mjs';
import {pagesCatalogPlugin} from './scripts/pages-catalog.mjs';

export default defineConfig(({mode}) => ({
  define: {__HAS_CRAFT_ORIGINALS__: JSON.stringify(hasCraftOriginals)},
  base: mode === 'pages' ? '/1030-xmsj/' : '/',
  // Figma transfer exports are local working files, not website assets.
  publicDir: mode === 'pages' ? false : 'public',
  build: {outDir: mode === 'pages' ? 'dist-pages' : 'dist'},
  plugins: [readerApiPlugin(), ...(mode === 'pages' ? [pagesCatalogPlugin(), {
    name: 'omit-figma-capture-from-published-site',
    transformIndexHtml: (html: string) => html.replace(/<script>if\(location\.hash\.includes\("figmacapture="\)\)[\s\S]*?<\/script>/, ''),
  }] : [localPaperFilesPlugin(),localImageFilesPlugin()])],
}));
