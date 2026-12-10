import type {Resource} from '../contracts/domain';
import {localPaper} from './local-papers';
import {localImage} from './local-images';

export const craftCollectionUrl='/search/results?source=craft_folder&sort=catalog&view=grid';

export function craftItem(resource:Resource) {
  if(resource.catalogOrigin!=='local_catalog')return;
  const item=resource.mediaType==='image'?localImage(resource.id):localPaper(resource.id);
  if(item?.collection && item.version===resource.versionId)return item;
}

export function sourceFolder(resource:Resource) {
  if(resource.catalogOrigin!=='local_catalog')return resource.catalogOrigin;
  if(craftItem(resource))return 'craft_folder';
  return resource.mediaType==='image'?'image_folder':'paper_folder';
}
