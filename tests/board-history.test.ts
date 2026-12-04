import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData,BoardNode,SourceAnchor} from '../contracts/domain';
import {BoardHistory,boardChanges,replayBoardChange} from '../src/board-history';
import {deleteBoardPlacements} from '../src/board-delete';
import {commitData,placeNode} from '../src/store';
import {saveBoardExcerpt} from '../src/board-reading-excerpt';
import {saveWorkspaceText} from '../src/workspace-cards';
import {createWhiteboard} from '../src/whiteboards';

const seed=()=>structuredClone(fixture) as AppData;
const pid='project-demo-01';

test('删除只移除当前白板的摆放，撤销与重做复原布局、分组成员和可视连接',()=>{
  const d=seed(),[a,b]=d.boardNodes.filter(n=>n.projectId===pid);
  const child=createWhiteboard(d,pid,undefined,'子白板');
  const reused=placeNode(d,pid,a.ref,child.id);
  Object.assign(a,{x:-230.5,y:450,width:348,height:178,color:'blue',groupId:'section'});
  b.groupId='section';
  d.groups.push({id:'section',projectId:pid,title:'版面',memberRefs:[a.ref,b.ref],sourceCollectionId:null,sourceCollectionRevision:null});
  d.edgeBindings.push({id:'plain',sourceNodeId:a.id,targetNodeId:b.id,relationId:null,label:'普通线'});
  const before=structuredClone(d);
  deleteBoardPlacements(d,pid,undefined,[a.id,reused.id]);
  assert.ok(!d.boardNodes.some(n=>n.id===a.id) && d.boardNodes.some(n=>n.id===reused.id));
  assert.deepEqual(d.groups.find(s=>s.id==='section')?.memberRefs,[b.ref]);
  assert.ok(!d.edgeBindings.some(e=>e.sourceNodeId===a.id||e.targetNodeId===a.id));
  for(const key of ['notes','resources','ideas','projectMembers','relations'] as const)assert.deepEqual(d[key],before[key]);
  const change=boardChanges(before,d);
  replayBoardChange(d,change,false);
  assert.deepEqual(d,before);
  replayBoardChange(d,change,true);
  assert.ok(!d.boardNodes.some(n=>n.id===a.id));
  assert.deepEqual(d.groups.find(s=>s.id==='section')?.memberRefs,[b.ref]);
});

test('摘录、放置、编辑按实际提交逐步撤销重做；其他白板坐标及不同操作保留',()=>{
  let d=seed();
  const timeline=new BoardHistory(),board='main',other='other';
  const resource=d.resources.find(r=>r.id==='DEMO-TEXT')!;
  const source=placeNode(d,pid,{kind:'resource',id:resource.id});
  const anchor:SourceAnchor={id:'new-source',resourceId:resource.id,resourceVersionId:resource.versionId,isDemo:true,
    kind:'text',paragraphId:'para-1',startOffset:0,endOffset:3,quote:'热水瓶'};
  const commit=(fn:(draft:AppData)=>void)=>{d=commitData(d,fn,()=>{});return true;};
  const save=(key:string,fn:(draft:AppData)=>void)=>{
    const before=d;commit(fn);timeline.record(key,before,d);
  };
  let noteId='',nodeId='';
  save(board,next=>{noteId=saveBoardExcerpt(next,source,resource,anchor,{title:'广告',body:'观察'},'library',[]).ref.id;});
  save(board,next=>{nodeId=saveBoardExcerpt(next,source,resource,anchor,{title:'',body:''},'board',[source],noteId).placed!.id;});
  const current=()=>d.notes.find(n=>n.id===noteId);
  const node=()=>d.boardNodes.find(n=>n.id===nodeId);
  save(board,next=>saveWorkspaceText(next,{kind:'note',id:noteId},'新标题','新正文','now'));
  assert.equal(node()?.ref.revision,2);
  save(other,next=>{next.ideas[0].body='其他白板编辑了自己的想法';});
  timeline.replay(board,false,commit);
  assert.equal(current()?.title,'广告');
  assert.equal(node()?.ref.revision,1);
  timeline.replay(board,false,commit);
  assert.ok(!node() && current() && d.anchors.some(a=>a.id===anchor.id));
  timeline.replay(board,false,commit);
  assert.ok(!current() && !d.anchors.some(a=>a.id===anchor.id));
  for(let i=0;i<3;i++)assert.ok(timeline.replay(board,true,commit));
  assert.equal(current()?.revisions.at(-1)?.body,'新正文');
  assert.equal(current()?.title,'新标题');
  assert.equal(node()?.ref.revision,2);
  assert.equal(d.ideas[0].body,'其他白板编辑了自己的想法');
  assert.equal(timeline.get(other).undo.length,1);
  assert.ok(!timeline.replay(board,false,()=>false));
  assert.equal(timeline.get(board).undo.length,3);
  assert.ok(timeline.replay(board,false,commit));
  save(board,next=>saveWorkspaceText(next,{kind:'note',id:noteId},'另一个改名','观察','later'));
  assert.equal(timeline.get(board).redo.length,0);
});

test('共享摘录的修改可以回退，另一白板稍后调整的位置保持，其他人随后提交的正文阻止回退',()=>{
  const initial=seed();
  const root=initial.boardNodes.find(n=>n.ref.kind==='note')!;
  const child=createWhiteboard(initial,pid,undefined,'副板');
  const sibling=placeNode(initial,pid,root.ref,child.id);
  const edit=(next:AppData)=>saveWorkspaceText(next,root.ref,'现标题','现正文','now');
  const next=commitData(initial,edit,()=>{});
  const step=boardChanges(initial,next);
  const siblingNode=next.boardNodes.find(n=>n.id===sibling.id)!;
  siblingNode.x+=399;
  replayBoardChange(next,step,false);
  assert.equal(siblingNode.x,sibling.x+399);
  assert.equal(siblingNode.ref.revision,root.ref.revision);
  replayBoardChange(next,step,true);
  const newer=commitData(next,d=>saveWorkspaceText(d,root.ref,'现标题','他处正文','later'),()=>{});
  const before=structuredClone(newer);
  assert.throws(()=>replayBoardChange(newer,step,false),/新的修改/);
  assert.deepEqual(newer,before);
});

test('摘录原文被后续笔记复用后，撤销创建不会丢弃仍在使用的原文或笔记',()=>{
  const original=seed();
  const resource=original.resources.find(r=>r.id==='DEMO-TEXT')!;
  const source=original.boardNodes.find(n=>n.ref.id===resource.id) as BoardNode;
  const next=structuredClone(original);
  const origin:SourceAnchor={id:'shared-anchor',kind:'text',isDemo:true,resourceId:resource.id,resourceVersionId:resource.versionId,paragraphId:'para-1',quote:'我的摘录'};
  const saved=saveBoardExcerpt(next,source,resource,origin,{body:'观察一',title:'摘录一'},'board',[source]);
  const change=boardChanges(original,next);
  saveBoardExcerpt(next,source,resource,origin,{body:'观察二',title:'摘录二'},'library',[]);
  assert.throws(()=>replayBoardChange(next,change,false),/另一条记录/);
  assert.ok(next.boardNodes.some(n=>n.id===saved.placed!.id));
  assert.equal(next.notes.filter(n=>n.revisions[0].anchorIds.includes(origin.id)).length,2);
});
