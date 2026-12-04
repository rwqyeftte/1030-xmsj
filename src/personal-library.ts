import type {AppData} from '../contracts/domain';

export function personalResourceIds(data:AppData) {
  const owner=data.session.userId;
  if (!owner) return new Set<string>();
  return new Set([
    ...data.personalSaves.filter(save=>save.userId===owner).map(save=>save.resourceId),
    ...data.collections.filter(collection=>collection.ownerId===owner)
      .flatMap(collection=>collection.members.filter(ref=>ref.kind==='resource').map(ref=>ref.id)),
    ...data.resources.filter(resource=>resource.ownerId===owner).map(resource=>resource.id),
  ]);
}
