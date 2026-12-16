import type {AppData, ObjectRef, ProjectMember, SourceAnchor} from '../contracts/domain';
import {craftBookId, craftBookVersion, craftPageForId, craftPages} from './craft-book';

// Old URLs embedded in notes, browser history and shared links referred to page 1 of a single spread.
export function legacyCraftUrl(path:string, search:string) {
  const params = new URLSearchParams(search);
  const match = path.match(/^\/resources\/([^/]+)(\/read)?$/);
  const workspace = path === '/me/workspace/card' && params.get('kind') === 'resource';
  const source = craftPageForId(match?.[1] ?? (workspace ? params.get('id') ?? '' : ''));
  if (source) {
    if (workspace) {
      params.delete('kind');
      params.delete('id');
    }
    params.set('page', String(source.order));
    return '/resources/' + craftBookId + (workspace || match?.[2] ? '/read' : '') + '?' + params;
  }
  if (path === '/compare') {
    let changed = false;
    for (const side of ['left','right']) {
      const page = craftPageForId(params.get(side) ?? '');
      if (!page) continue;
      params.set(side, craftBookId);
      params.set(side + 'Page', String(page.order));
      changed = true;
    }
    if (changed) return path + '?' + params;
  }
  if (craftPageForId(params.get('paperFocus') ?? '')) {
    params.set('paperFocus', craftBookId);
    return path + '?' + params;
  }
}

function bookAnchor(anchor:SourceAnchor):SourceAnchor {
  const source = craftPageForId(anchor.resourceId);
  if (!source) return anchor;
  const base = {...anchor, resourceId:craftBookId};
  // An invalid selection must stay marked as stale after migration.
  if (source.version !== anchor.resourceVersionId) return base;
  if (anchor.kind === 'record') {
    return {id:anchor.id, resourceId:craftBookId, resourceVersionId:craftBookVersion,
      isDemo:anchor.isDemo, kind:'pdf', page:source.order};
  }
  if (anchor.kind !== 'pdf' || anchor.page !== 1) return base;
  return {...anchor, resourceId:craftBookId, resourceVersionId:craftBookVersion, page:source.order};
}

const isBook = (ref:ObjectRef) => ref.kind === 'resource' && ref.id === craftBookId;
const bookId = (id:string) => craftPageForId(id) ? craftBookId : id;
export function bookRef(ref:ObjectRef):ObjectRef {
  return ref.kind === 'resource' && craftPageForId(ref.id) ? {...ref, id:craftBookId} : ref;
}

function mergedRefs(refs:ObjectRef[]) {
  let included = false;
  return refs.map(bookRef).filter(ref => {
    if (!isBook(ref)) return true;
    if (included) return false;
    included = true;
    return true;
  });
}

function mergeProjectMembers(members:ProjectMember[]) {
  const byProject = new Map<string,ProjectMember>();
  return members.filter(member => {
    member.ref = bookRef(member.ref);
    if (!isBook(member.ref)) return true;
    const existing = byProject.get(member.projectId);
    if (!existing) {
      byProject.set(member.projectId, member);
      return true;
    }
    if (existing.reading !== member.reading) existing.reading = 'reading';
    if (existing.selection !== member.selection) existing.selection = 'candidate';
    existing.reason = [...new Set([existing.reason,member.reason].filter(Boolean))].join('\n');
    return false;
  });
}

// Called before the catalogue refresh, while the previously stored volume entries still exist.
export function upgradeCraftBook(data:AppData) {
  const legacy = data.resources.some(r => r.catalogOrigin === 'local_catalog' && r.visibility === 'public' && craftPageForId(r.id));
  if (!legacy) return data;
  const next = structuredClone(data);
  const saves = new Map<string,AppData['personalSaves'][number]>();
  next.personalSaves = next.personalSaves.filter(save => {
    save.resourceId = bookId(save.resourceId);
    if (save.resourceId !== craftBookId) return true;
    const prior = saves.get(save.userId);
    if (!prior) {
      saves.set(save.userId, save);
      return true;
    }
    if (prior.savedAt < save.savedAt) prior.savedAt = save.savedAt;
    return false;
  });
  next.anchors = next.anchors.map(bookAnchor);
  for (const note of next.notes) if (note.quickResourceId) note.quickResourceId = bookId(note.quickResourceId);
  for (const collection of next.collections) collection.members = mergedRefs(collection.members);
  next.projectMembers = mergeProjectMembers(next.projectMembers);
  // Keep the original placement IDs, geometry and connections, including multiple spreads on one canvas.
  for (const node of next.boardNodes) {
    const page = node.ref.kind === 'resource' && craftPageForId(node.ref.id);
    if (page) {
      node.ref = bookRef(node.ref);
      node.sourcePage = page.order;
    }
  }
  for (const group of next.groups) group.memberRefs = mergedRefs(group.memberRefs);
  for (const relation of next.relations) {
    relation.from = bookRef(relation.from);
    relation.to = bookRef(relation.to);
  }
  for (const plan of next.researchPlans) {
    for (const section of Object.values(plan.sections)) section.refs = mergedRefs(section.refs);
  }
  for (const idea of next.ideas) {
    for (const source of idea.summary?.sources ?? []) {
      const page = source.ref.kind === 'resource' && craftPageForId(source.ref.id);
      if (page && source.resourceVersionId === page.version) source.resourceVersionId = craftBookVersion;
      source.ref = bookRef(source.ref);
    }
  }
  for (const tag of next.cardTags ?? []) {
    tag.cards = mergedRefs(tag.cards);
    for (const cell of tag.values ?? []) cell.card = bookRef(cell.card);
  }
  for (const topic of next.topics) topic.resourceIds = [...new Set(topic.resourceIds.map(bookId))];
  for (const item of next.aiCandidates) item.allowedResourceIds = [...new Set(item.allowedResourceIds.map(bookId))];
  next.resources = next.resources.filter(r => !(r.catalogOrigin === 'local_catalog' && r.visibility === 'public' && craftPageForId(r.id)));
  return next;
}

// Session drafts may exist even if the reader has never saved the catalogue to local storage.
export function upgradeCraftDrafts(storage:Storage) {
  const prefix = 'literature-center:draft:default:';
  const byVersion = new Map(craftPages.map(page => [page.version, page]));
  const keys = Array.from({length:storage.length}, (_, index) => storage.key(index));
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue;
    const draftKey = key.slice(prefix.length);
    const [kind, ...parts] = draftKey.split(':');
    const source = kind === 'reader-note' ? craftPageForId(parts[0]) : byVersion.get(parts.at(-1) ?? '');
    if (!source || !['reader-note','board-reader','board-excerpts','board-quick'].includes(kind)) continue;
    try {
      const draft = JSON.parse(storage.getItem(key) ?? 'null');
      if (!draft) continue;
      let target:string;
      if (kind === 'reader-note') {
        target = prefix + kind + ':' + craftBookId + ':' + source.order;
        if (draft.anchor) draft.anchor = bookAnchor(draft.anchor);
      } else if (kind === 'board-quick') {
        target = prefix + [kind, ...parts.slice(0,-2), craftBookId, craftBookVersion, source.order].join(':');
      } else {
        target = prefix + [kind, ...parts.slice(0,-1), craftBookVersion].join(':');
        if (kind === 'board-reader') draft.page = source.order;
        else {
          if (draft.active) draft.active = bookAnchor(draft.active);
          for (const entry of draft.drafts ?? []) entry.anchor = bookAnchor(entry.anchor);
        }
      }
      if (storage.getItem(target) !== null) continue;
      storage.setItem(target, JSON.stringify(draft));
      storage.removeItem(key);
    } catch { /* An unreadable draft stays under its original key. */ }
  }
}
