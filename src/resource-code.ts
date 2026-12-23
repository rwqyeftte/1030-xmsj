import type {Resource} from '../contracts/domain';

// Preserve stored IDs and links while presenting stable catalogue numbers.
const displayCodes:Record<string,string> = {
  'DEMO-TEXT':'R01', 'DEMO-IMAGE':'R02', 'DEMO-VIDEO':'R03',
  'DEMO-RESTRICTED':'R04', 'PRIVATE-DEMO':'R05',
};

export function resourceCode(resource: Pick<Resource, 'id' | 'isDemo'>): string {
  return resource.isDemo ? displayCodes[resource.id] ?? resource.id : resource.id;
}

// Shared links use public codes. Old links and all stored references keep
// resolving to the same records, including anchors in the reader.
const idsByCode = new Map(Object.entries(displayCodes).map(([id, code]) => [code, id]));

export function resolveResourcePath(pathname: string): string {
  return pathname.replace(/^\/resources\/([^/]+)(?=\/|$)/, (path, code) => {
    const id = idsByCode.get(code);
    return id ? '/resources/' + id : path;
  });
}
