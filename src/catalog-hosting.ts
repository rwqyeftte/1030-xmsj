// Pages serves the same editions as static files under the repository subpath.
const published=import.meta.env?.MODE==='pages';
const root=(import.meta.env?.BASE_URL||'/').replace(/\/?$/,'/')+'catalog/';
export const paperFiles=published?root+'papers/':'/api/local-papers/';
export const imageFiles=published?root+'images/':'/api/local-images/';
export const paperIndexUrl=paperFiles+(published?'search-index.json':'search-index');
declare const __HAS_CRAFT_ORIGINALS__: boolean;
export const craftReadingCopies = published || (typeof __HAS_CRAFT_ORIGINALS__!=='undefined' && !__HAS_CRAFT_ORIGINALS__);
export const craftPaperFiles=published?root+'craft/papers/':'/api/craft-papers/';
export const craftImageFiles=published?root+'craft/images/':'/api/craft-images/';
export const craftIndexUrl=craftPaperFiles+(published?'search-index.json':'search-index');
export const pdfEngineFiles=published?root+'pdf-engine/':'/api/local-pdf-engine/';

export function catalogAvailable() {
  return published || typeof location==='undefined' || ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
}
