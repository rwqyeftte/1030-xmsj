import edition from '../contracts/craft-book.json';
import covers from '../contracts/craft-image-catalog.json';
import plates from '../contracts/craft-paper-catalog.json';
import {craftImageFiles, craftPaperFiles, craftReadingCopies} from './catalog-hosting';

export const craftBookId = edition.id;
export const craftBookVersion = edition.version;
export const craftPages = [...plates].sort((a, b) => a.order - b.order);
export const craftCover = covers[0];
export const craftTitle = craftPages[0].editionTitle;
export const craftSubtitle = craftPages[0].editionSubtitle;
export const craftBookTitle = craftTitle + ' · ' + craftSubtitle;
export const craftBookPath = '/resources/' + craftBookId;
export const craftCoverThumb = craftImageFiles + craftCover.id + '-thumb.jpg';
export const craftSections = [...new Set(craftPages.map(page => page.section))].map(name => ({
  name, pages: craftPages.filter(page => page.section === name),
}));
export const craftSubjects = [...new Set([...craftCover.subjects, ...craftPages.flatMap(page => page.subjects)])];
const pagesById = new Map(craftPages.map(page => [page.id, page]));

export function craftPageForId(id: string) {
  return pagesById.get(id);
}

export function craftOriginalPageUrl(page: number) {
  const plate = craftPages[page - 1];
  if (!plate) return;
  const originals = craftReadingCopies
    ? 'https://github.com/rwqyeftte/1030-xmsj/releases/download/craft-originals-2026-12/'
    : craftPaperFiles;
  return originals + plate.id + '.pdf';
}

export function craftPagePreviewUrl(page: number) {
  const plate = craftPages[page - 1];
  if (plate) return craftPaperFiles + plate.id + '-cover.jpg';
}

// The fold-out jacket remains addressable for image annotations, under the book's catalogue entry.
export function isCatalogEntry(resource: {id: string; catalogOrigin?: string}) {
  return resource.catalogOrigin !== 'local_catalog' || resource.id !== craftCover.id;
}
