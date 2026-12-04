import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData,SourceAnchor} from '../contracts/domain';
import {saveBoardExcerpt} from '../src/board-reading-excerpt';
import {commitData,placeNode} from '../src/store';

const seed=()=>structuredClone(fixture) as AppData;
const pid='project-demo-01';
test('空观察可以先存摘录，放上子白板复用同一摘录，同时保留所有选区坐标',()=>{
  for(const selection of [
    {kind:'text',paragraphId:'para-1',endParagraphId:'para-2',startOffset:2,endOffset:3,quote:'两段原文'},
    {kind:'image',x:.1,y:.2,width:.25,height:.3},
    {kind:'pdf',page:3,selection:{rects:[{x:.05,y:.45,width:.6,height:.1}],quote:'扫描选段',ocr:true}},
    {kind:'video',startSec:3,endSec:6},
  ] as const){
    const d=seed();
    const resource=d.resources.find(r=>r.id===({text:'DEMO-TEXT',image:'DEMO-IMAGE',video:'DEMO-VIDEO',pdf:'A02'}[selection.kind]))!;
    const boardId='child-excerpts';
    (d.whiteboards??=[]).push({projectId:pid,id:boardId,title:'摘录子板'});
    const source=placeNode(d,pid,{kind:'resource',id:resource.id},boardId);
    const anchor={...selection,id:'selected-source',resourceId:resource.id,resourceVersionId:resource.versionId,isDemo:resource.isDemo} as SourceAnchor;
    const initial=d.boardNodes.length;
    const saved=saveBoardExcerpt(d,source,resource,anchor,'','library',[source]);
    assert.equal(d.boardNodes.length,initial);
    assert.ok(d.projectMembers.some(m=>m.projectId===pid&&m.ref.id===saved.ref.id));
    const note=d.notes.find(n=>n.id===saved.ref.id)!;
    assert.deepEqual(d.anchors.find(a=>a.id===note.revisions[0].anchorIds[0]),anchor);
    assert.equal(note.revisions[0].body,'');
    const placed=saveBoardExcerpt(d,source,resource,anchor,'','board',[source],note.id);
    const repeated=saveBoardExcerpt(d,source,resource,{...anchor,id:'new-selection'},'','board',[source]);
    assert.equal(placed.placed?.boardId,boardId);
    assert.deepEqual(placed.ref,saved.ref);
    assert.equal(repeated.placed?.id,placed.placed?.id);
    assert.equal(d.boardNodes.length,initial+1);
  }
});
test('摘录提交失败不泄露半条记录，归档后不可保存或放置',()=>{
  const d=seed(),resource=d.resources.find(r=>r.id==='DEMO-IMAGE')!;
  const node=placeNode(d,pid,{kind:'resource',id:resource.id});
  const anchor:SourceAnchor={id:'test-area',kind:'image',resourceId:resource.id,resourceVersionId:resource.versionId,isDemo:true,x:.1,y:0,width:.7,height:1};
  const original=JSON.stringify(d);
  const save=(next:AppData)=>saveBoardExcerpt(next,node,resource,anchor,'保留我的观察','board',[node]);
  assert.throws(()=>commitData(d,save,()=>{throw Error('quota');}),/quota/);
  assert.equal(JSON.stringify(d),original);
  d.projects.find(p=>p.id===pid)!.status='archived';
  assert.throws(()=>save(d),/只读/);
  assert.throws(()=>saveBoardExcerpt(d,node,resource,anchor,'','library',[node]),/只读/);
});
