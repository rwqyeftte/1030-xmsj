import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData, SourceAnchor} from '../contracts/domain';
import seed from '../contracts/fixtures.json';
import {craftBookId, craftBookVersion, craftCover, craftPages} from '../src/craft-book';
import {legacyCraftUrl, upgradeCraftBook, upgradeCraftDrafts} from '../src/craft-book-migration';
import {withLocalPapers} from '../src/local-papers';
import {routeLocation} from '../src/routing';
import {cardMentions} from '../src/workspace-cards';

const page = craftPages[11];
const last = craftPages.at(-1)!;
const anchor:SourceAnchor = {
  id:'saved-selection', kind:'pdf', page:1, resourceId:page.id, resourceVersionId:page.version, isDemo:false,
  selection:{quote:'1986年五月中旬',rects:[{x:0.11,y:0.42,width:0.21,height:0.03}]},
};

test('旧分件详情、精读、对照和白板链接按原目录定位，保留上下文', () => {
  for (const plate of craftPages) {
    const original = '/resources/' + plate.id + '/read?page=1&anchorId=old&projectId=test&ctx=abc';
    const loc = routeLocation(new URL('https://example.com/1030-xmsj/#'+original),true);
    const url = new URL(legacyCraftUrl(loc.pathname,loc.search)!, 'https://example.com');
    assert.equal(url.pathname,'/resources/'+craftBookId+'/read');
    assert.deepEqual(Object.fromEntries(url.searchParams),{page:String(plate.order),anchorId:'old',projectId:'test',ctx:'abc'});
    assert.equal(legacyCraftUrl(url.pathname,url.search),undefined);
    assert.equal(legacyCraftUrl('/resources/'+plate.id,''),'/resources/'+craftBookId+'?page='+plate.order);
  }
  const compare = new URL(legacyCraftUrl('/compare','?left='+page.id+'&right='+last.id+'&leftPage=1')!,'https://example.com');
  assert.deepEqual(Object.fromEntries(compare.searchParams),{left:craftBookId,right:craftBookId,leftPage:'12',rightPage:'51'});
  assert.equal(legacyCraftUrl('/me/workspace/card','?kind=resource&id='+last.id),'/resources/'+craftBookId+'/read?page=51');
  assert.equal(legacyCraftUrl('/resources/'+craftCover.id+'/read',''),undefined);
  assert.equal(legacyCraftUrl('/resources/LP-unrelated',''),undefined);
  assert.deepEqual(cardMentions('@[原图版](resource:'+page.id+')'),[{kind:'resource',id:craftBookId}]);
});

test('旧收藏按用户归并，选区、项目状态、画布位置和连线均可回溯', () => {
  const input = structuredClone(seed) as AppData;
  const u = input.session.userId!;
  const projectId = input.projects[0].id;
  const refs = [page,last].map(p=>({kind:'resource' as const,id:p.id}));
  input.resources.push(...[page,last].map(p=>({...input.resources[0],id:p.id,versionId:p.version,
    catalogOrigin:'local_catalog' as const,visibility:'public' as const})));
  input.personalSaves = [
    {resourceId:page.id,userId:u,savedAt:'2026-12-11'},
    {resourceId:last.id,userId:u,savedAt:'2026-12-12'},
    {resourceId:last.id,userId:'another-user',savedAt:'2026-12-13'},
  ];
  input.collections[0].members = refs;
  input.projectMembers = refs.map((ref,i)=>({id:'member-'+i,projectId,ref,selection:'included',reading:i?'unread':'read',reason:'学习'+i}));
  input.boardNodes = refs.map((ref,i)=>({...input.boardNodes[0],id:'node-'+i,projectId,ref,x:80+300*i}));
  input.edgeBindings = [{id:'edge',relationId:null,sourceNodeId:'node-0',targetNodeId:'node-1',label:'观察'}];
  input.anchors.push(anchor,{...anchor,id:'stale',resourceVersionId:'old-version'});
  input.notes[0].revisions[0].anchorIds = [anchor.id];
  const snapshot = structuredClone(input);
  const after = withLocalPapers(upgradeCraftBook(input));
  assert.deepEqual(input,snapshot);
  assert.equal(after.resources.filter(r=>r.id===craftBookId).length,1);
  assert.ok(!after.resources.some(r=>r.id===page.id || r.id===last.id));
  assert.deepEqual(after.personalSaves,[{userId:u,resourceId:craftBookId,savedAt:'2026-12-12'},
    {userId:'another-user',resourceId:craftBookId,savedAt:'2026-12-13'}]);
  assert.deepEqual(after.collections[0].members,[{kind:'resource',id:craftBookId}]);
  assert.equal(after.projectMembers.length,1);
  assert.equal(after.projectMembers[0].reading,'reading');
  assert.equal(after.projectMembers[0].reason,'学习0\n学习1');
  assert.deepEqual(after.boardNodes.map(n=>[n.ref.id,n.sourcePage,n.x]),[[craftBookId,12,80],[craftBookId,51,380]]);
  assert.deepEqual(after.edgeBindings,input.edgeBindings);
  assert.deepEqual(after.notes,input.notes);
  assert.deepEqual(after.anchors.find(a=>a.id===anchor.id),
    {...anchor,resourceId:craftBookId,resourceVersionId:craftBookVersion,page:12});
  assert.notEqual(after.anchors.find(a=>a.id==='stale')?.resourceVersionId,craftBookVersion);
  assert.equal(upgradeCraftBook(after),after);
});

test('多份未提交草稿分别跟随原页，重载时保留新稿', () => {
  const prefix = 'literature-center:draft:default:';
  const entries = new Map([
    [prefix+'reader-note:'+page.id,JSON.stringify({body:'原稿',anchor})],
    [prefix+'reader-note:'+last.id,JSON.stringify({body:'另一页'})],
    [prefix+'board-excerpts:u:p:n:'+page.version,JSON.stringify({active:anchor,drafts:[{anchor,body:'白板摘录'}]})],
  ]);
  const storage = {
    get length(){return entries.size;},
    key:(i:number)=>[...entries.keys()][i]??null,
    getItem:(k:string)=>entries.get(k)??null,
    removeItem:(k:string)=>entries.delete(k),
    setItem:(k:string,v:string)=>entries.set(k,v),
  } as Storage;
  upgradeCraftDrafts(storage);
  const key = prefix+'reader-note:'+craftBookId+':12';
  assert.equal(JSON.parse(entries.get(key)!).anchor.page,12);
  assert.equal(JSON.parse(entries.get(prefix+'reader-note:'+craftBookId+':51')!).body,'另一页');
  const board = JSON.parse(entries.get(prefix+'board-excerpts:u:p:n:'+craftBookVersion)!);
  assert.equal(board.active.resourceId,craftBookId);
  assert.equal(board.drafts[0].anchor.page,12);
  assert.equal(board.drafts[0].body,'白板摘录');
  entries.set(key,'{"body":"新稿"}');
  upgradeCraftDrafts(storage);
  assert.equal(JSON.parse(entries.get(key)!).body,'新稿');
});
