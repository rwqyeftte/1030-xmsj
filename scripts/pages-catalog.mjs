import {constants,createReadStream} from 'node:fs';
import {craftCovers,craftReadings} from './craft-collection.mjs';
import {writeCraftBook} from './craft-book.mjs';
import {createHash} from 'node:crypto';
import {copyFile, cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {partSize, pdfPartNames, readMultipartPdf} from './catalog-parts.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = join(root, 'catalog-assets');
const contracts = join(root, 'contracts');
const imageExtensions = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};
const readJson = async name => JSON.parse(await readFile(join(contracts, name), 'utf8'));

// Both local import and the CI build use the same file list and the reviewed catalog hashes.
async function catalogFiles() {
  const papers = await readJson('local-paper-catalog.json');
  const images = await readJson('local-image-catalog.json');
  const files = [];
  const names = new Set();
  function add(name, sourcePath, sha256) {
    if (names.has(name) || !/^[0-9a-f]{64}$/.test(sha256)) throw Error('Invalid catalog entry: ' + name);
    names.add(name);
    files.push({name, sourcePath, sha256});
  }
  for (const paper of papers) {
    if (paper.id !== 'LP-' + paper.version.slice(0, 12)) throw Error('Invalid paper ID: ' + paper.id);
    const name = 'papers/' + paper.id;
    const original = join(root, '../论文', paper.filename);
    if (paper.pdfCache) {
      if (paper.pdfCache !== paper.id + '.pdf') throw Error('Invalid reading copy: ' + paper.id);
      add(name + '.caj', original, paper.version);
      add(name + '.pdf', join(root, '.local-paper-cache', paper.pdfCache), paper.pdfVersion);
    } else {
      add(name + '.pdf', original, paper.version);
    }
    add(name + '-cover.jpg', join(root, '.local-paper-cache', paper.id + '-cover.jpg'), paper.coverVersion);
  }
  for (const image of images) {
    const ext = imageExtensions[image.mime];
    if (!ext || image.id !== 'LI-' + image.version.slice(0, 12)) throw Error('Invalid image: ' + image.id);
    const name = 'images/' + image.id;
    add(name + '.' + ext, join(root, '../图片', image.filename), image.version);
    add(name + '-thumb.jpg', join(root, '.local-image-cache', image.id + '.jpg'), image.thumbVersion);
  }
  return {files, papers, images};
}

async function copyCatalog(destination, importing) {
  const {files, papers, images} = await catalogFiles();
  await mkdir(join(destination, 'papers'), {recursive: true});
  await mkdir(join(destination, 'images'), {recursive: true});
  for (const file of files) {
    const input = importing ? file.sourcePath : join(assets, file.name);
    const output = join(destination, file.name);
    const filename = basename(file.name);
    const multipart = importing ? undefined : await readMultipartPdf(dirname(input), filename, file.sha256);
    const bytes = multipart ?? await readFile(input);
    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error('Catalog file changed: ' + input);
    const parts = importing ? pdfPartNames(filename) : [];
    if (!parts.length) {
      await writeFile(output, bytes);
      continue;
    }
    if (parts.length !== Math.ceil(bytes.length / partSize)) throw Error('Unexpected PDF size: ' + filename);
    for (const [index, part] of parts.entries()) {
      await writeFile(join(dirname(output), part), bytes.subarray(index * partSize, (index + 1) * partSize));
    }
    await rm(output, {force: true});
  }
  console.log(`Verified ${papers.length} documents and ${images.length} images (${files.length} catalog files).`);
  return papers;
}

// Pages uses compact PDFs with the same page geometry and selectable text as the originals.
async function copyCraftCatalog(destination) {
  const papers=await readJson('craft-paper-catalog.json');
  const images=await readJson('craft-image-catalog.json');
  const index=await readJson('craft-paper-pages.json');
  const readings=JSON.parse(await readFile(join(craftReadings,'manifest.json'),'utf8'));
  const pdfDir=join(destination,'craft','papers');
  const imageDir=join(destination,'craft','images');
  await mkdir(pdfDir,{recursive:true});
  await mkdir(imageDir,{recursive:true});
  async function copyVerified(input,output,version) {
    await copyFile(input,output,constants.COPYFILE_FICLONE);
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(output)) hash.update(chunk);
    if(hash.digest('hex')!==version) throw Error('Catalog file changed: '+input);
  }
  for(const paper of papers) {
    if(index[paper.id]?.version!==paper.version || index[paper.id].pages.length!==paper.pageCount)
      throw Error('Full-text index differs from album page: '+paper.filename);
    const reading=readings[paper.id];
    if(reading?.original!==paper.version) throw Error('Reading edition differs from original: '+paper.filename);
    const filename=paper.id+'.pdf';
    await copyVerified(join(craftReadings,filename),join(pdfDir,filename),reading.reading);
    await copyVerified(join(craftCovers,paper.id+'-cover.jpg'),join(pdfDir,paper.id+'-cover.jpg'),paper.coverVersion);
  }
  for(const image of images) {
    const filename=image.id+'.'+imageExtensions[image.mime];
    await copyVerified(join(craftReadings,filename),join(imageDir,filename),image.version);
    await copyVerified(join(craftCovers,image.id+'.jpg'),join(imageDir,image.id+'-thumb.jpg'),image.thumbVersion);
  }
  await copyFile(join(contracts,'craft-paper-pages.json'),join(pdfDir,'search-index.json'));
  await writeCraftBook(pdfDir);
  console.log(`Verified album: ${papers.length} pages in one volume and ${images.length} cover image.`);
}

async function writePagesCatalog(destination) {
  const papers = await copyCatalog(destination, false);
  await copyCraftCatalog(destination);
  const searchFile = join(contracts, 'local-paper-pages.json');
  const index = JSON.parse(await readFile(searchFile, 'utf8'));
  if (Object.keys(index).length !== papers.length || papers.some(paper =>
    index[paper.id]?.version !== paper.version || index[paper.id].pages?.length !== paper.pageCount
  )) throw Error('The full-text index and published documents differ.');
  await copyFile(searchFile, join(destination, 'papers', 'search-index.json'));
  const engine = join(destination, 'pdf-engine');
  await mkdir(engine, {recursive: true});
  for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
    await cp(join(root, 'node_modules', 'pdfjs-dist', directory), join(engine, directory), {recursive: true});
  }
}

export function pagesCatalogPlugin() {
  return {
    name: 'publish-verified-catalog',
    apply: 'build',
    async writeBundle(options) {
      await writePagesCatalog(join(options.dir ?? dirname(options.file), 'catalog'));
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--import') throw Error('Usage: node scripts/pages-catalog.mjs --import');
  await copyCatalog(assets, true);
}
