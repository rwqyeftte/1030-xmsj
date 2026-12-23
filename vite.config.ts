import {defineConfig} from 'vite';

import {hasCraftOriginals} from './scripts/craft-collection.mjs';
import {readerApiPlugin} from './scripts/reader-api.mjs';
import {localImageFilesPlugin} from './scripts/local-image-files.mjs';
import {localPaperFilesPlugin} from './scripts/local-paper-files.mjs';
import {pagesCatalogPlugin} from './scripts/pages-catalog.mjs';

// Organization Pages sites are served at /, project sites under the repo name.
// Keep local Pages builds compatible with the existing project deployment.
export function deploymentBase(mode: string, repository?: string) {
  if (mode !== 'pages') return '/';
  const [owner, name] = (repository || '').split('/');
  if (!owner || !name) return '/1030-xmsj/';
  return name.toLowerCase() === owner.toLowerCase() + '.github.io' ? '/' : '/' + name + '/';
}

export default defineConfig(({mode}) => ({
  define: {__HAS_CRAFT_ORIGINALS__: JSON.stringify(hasCraftOriginals)},
  base: deploymentBase(mode, process.env.GITHUB_REPOSITORY),
  // Figma transfer exports are local working files, not website assets.
  publicDir: mode === 'pages' ? false : 'public',
  build: {outDir: mode === 'pages' ? 'dist-pages' : 'dist'},
  plugins: [readerApiPlugin(), ...(mode === 'pages' ? [pagesCatalogPlugin(), {
    name: 'omit-figma-capture-from-published-site',
    transformIndexHtml: (html: string) => html.replace(/<script>if\(location\.hash\.includes\("figmacapture="\)\)[\s\S]*?<\/script>/, ''),
  }] : [localPaperFilesPlugin(),localImageFilesPlugin()])],
}));
