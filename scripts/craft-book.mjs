import {createHash, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PDFDocument, PDFHexString, PDFName} from 'pdf-lib';
import {craftReadings} from './craft-collection.mjs';

const contract = new URL('../contracts/craft-book.json', import.meta.url);
export const craftBook = JSON.parse(readFileSync(contract, 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Keep sections collapsed in the downloaded PDF, with a bookmark for every spread.
function addBookmarks(pdf, sections) {
  const {context, catalog} = pdf;
  function siblings(parent, items) {
    const refs = items.map(() => context.nextRef());
    items.forEach((item, i) => {
      context.assign(refs[i], context.obj({
        Parent: parent, Prev: refs[i - 1], Next: refs[i + 1],
        Title: PDFHexString.fromText(item.title), Dest: [item.page, 'Fit'],
        ...(item.children && siblings(refs[i], item.children)),
      }));
    });
    return {First: refs[0], Last: refs.at(-1), Count: -items.length};
  }
  const root = context.nextRef();
  context.assign(root, context.obj({Type: 'Outlines', ...siblings(root, sections), Count: sections.length}));
  catalog.set(PDFName.of('Outlines'), root);
}

async function assembleBook() {
  const papers = JSON.parse(await readFile(new URL('../contracts/craft-paper-catalog.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(await readFile(join(craftReadings, 'manifest.json'), 'utf8'));
  papers.sort((a, b) => a.order - b.order);
  if (papers.length !== craftBook.pageCount) throw Error('画集页数与目录不符');

  // Suppress automatic timestamps so the file hash and note anchors survive rebuilds.
  const pdf = await PDFDocument.create({updateMetadata: false});
  pdf.setTitle(papers[0].editionTitle + '：' + papers[0].editionSubtitle, {showInWindowTitleBar: true});
  pdf.setLanguage('zh-CN');
  const sections = [];
  const layers = [];
  for (const [index, paper] of papers.entries()) {
    const record = manifest[paper.id];
    if (paper.order !== index + 1 || paper.pageCount !== 1 || record?.original !== paper.version) {
      throw Error('画集页序或来源不符：' + paper.filename);
    }
    const bytes = await readFile(join(craftReadings, paper.id + '.pdf'));
    if (sha256(bytes) !== record.reading) throw Error('画集阅读文件已变化：' + paper.filename);
    const source = await PDFDocument.load(bytes, {updateMetadata: false});
    if (source.getPageCount() !== 1) throw Error('画集分件页数不符：' + paper.filename);
    const [page] = await pdf.copyPages(source, [0]);
    pdf.addPage(page);
    // Each spread has one visible print layer. Register the copied layer in the new catalog.
    const properties = page.node.Resources().lookup(PDFName.of('Properties'));
    layers.push(...properties.values());
    if (sections.at(-1)?.title !== paper.section) {
      sections.push({title: paper.section, page: page.ref, children: []});
    }
    sections.at(-1).children.push({title: paper.title, page: page.ref});
  }
  pdf.catalog.set(PDFName.of('OCProperties'), pdf.context.obj({OCGs: layers, D: {ON: layers, Order: layers}}));
  addBookmarks(pdf, sections);
  return pdf.save({useObjectStreams: false});
}

export async function writeCraftBook(directory) {
  const bytes = await assembleBook();
  if (sha256(bytes) !== craftBook.version) throw Error('整册画集校验失败，请核对版本及原页');
  await mkdir(directory, {recursive: true});
  const path = join(directory, craftBook.id + '.pdf');
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, bytes, {flag: 'wx'});
    await rename(temporary, path);
  } finally {
    await rm(temporary, {force: true});
  }
}

// Regenerate the contract only when deliberately updating the reading edition.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === '--update-version') {
  const version = sha256(await assembleBook());
  await writeFile(contract, JSON.stringify({...craftBook, version}, null, 2) + '\n');
}
