import assert from 'node:assert/strict';
import test from 'node:test';
import type {AppData} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import {addSummaryCard} from '../src/board-summary';
import {commitData,placeNode} from '../src/store';
import {createWhiteboard,whiteboardPath,cardLocations,moveWhiteboard,renameWhiteboard,deleteWhiteboard} from '../src/whiteboards';
import {canvasUrl,rememberCanvas,lastCanvasUrl} from '../src/workbench-navigation';

const projectId='project-demo-01';
function seed(){return structuredClone(fixtures) as AppData;}

test('nested boards share the underlying card, with separate placements and no changes to the legacy root',()=>{
  const data=seed();
  const existing=data.boardNodes.find(n=>n.projectId===projectId)!;
  const original=structuredClone(existing);
  const child=createWhiteboard(data,projectId,undefined,'广告');
  const grandchild=createWhiteboard(data,projectId,child.id,'图像');
  const childNode=placeNode(data,projectId,existing.ref,child.id);
  childNode.x+=700;
  assert.deepEqual(existing,original);
  assert.equal(placeNode(data,projectId,existing.ref).id,existing.id);
  assert.equal(placeNode(data,projectId,existing.ref,child.id).id,childNode.id);
  assert.notEqual(placeNode(data,projectId,existing.ref,grandchild.id).id,childNode.id);
  assert.equal(data.projectMembers.filter(m=>m.projectId===projectId && m.ref.id===existing.ref.id).length,1);
  assert.deepEqual(whiteboardPath(data,projectId,grandchild.id).map(p=>p.title),['日用品广告研究','广告','图像']);
  const locations=cardLocations(data,existing.ref);
  assert.equal(locations.length,3);
  const last=locations.find(l=>l.boardId===grandchild.id)!;
  assert.equal(last.title,'日用品广告研究 / 广告 / 图像');
  assert.match(canvasUrl(last.projectId,last.boardId,last.nodeId),new RegExp('boardId='+grandchild.id+'.*focusNodeId='+last.nodeId));
  assert.throws(()=>createWhiteboard(data,'project-empty',child.id,'意外归属'),/不存在/);
  assert.throws(()=>placeNode(data,'project-empty',existing.ref,child.id),/不存在/);
  assert.throws(()=>createWhiteboard(data,'project-archived',undefined,'只读'),/只读/);
  data.session.userId=null;
  assert.equal(cardLocations(data,existing.ref).length,0);
});

test('a summary belongs to its input board and reads shared idea cards from the original project',()=>{
  const data=seed();
  const idea=data.ideas[0];
  const board=createWhiteboard(data,'project-empty',undefined,'对读');
  const a=placeNode(data,'project-empty',{kind:'idea',id:idea.id},board.id);
  const b=placeNode(data,'project-empty',{kind:'resource',id:'I05'},board.id);
  const output=addSummaryCard(data,'project-empty',[a.id,b.id],'','材料汇总','shared-summary','today');
  assert.equal(output.boardId,board.id);
  assert.ok(data.ideas.find(i=>i.id===output.ref.id)!.summary?.sources.some(s=>s.ref.id===idea.id));
  const rootPlacement=placeNode(data,'project-empty',b.ref);
  assert.throws(()=>addSummaryCard(data,'project-empty',[a.id,rootPlacement.id],'','混合白板','bad','today'),/同一张白板/);
});

test('old bookmarks still resolve to the root, while nested bookmarks can be resumed and validated',()=>{
  const data=seed(),project=data.projects.find(p=>p.id===projectId)!;
  const board=createWhiteboard(data,projectId,undefined,'素材');
  const storage=new Map([['literature-center:last-canvas:'+project.ownerId,project.id]]);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)
  }});
  try{
    assert.equal(lastCanvasUrl(data),canvasUrl(projectId));
    rememberCanvas(project,project.ownerId,board.id);
    assert.equal(lastCanvasUrl(data),canvasUrl(projectId,board.id));
    data.whiteboards=[];
    assert.equal(lastCanvasUrl(data),canvasUrl(projectId));
    project.status='archived';
    assert.equal(lastCanvasUrl(data),undefined);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});

test('undo from one board preserves unrelated edits and detects a later edit to the same shared card',async()=>{
  const {boardChanges,replayBoardChange}=await import('../src/board-history');
  const initial=seed(),after=structuredClone(initial);
  after.ideas[0].body='edited on board';
  const change=boardChanges(initial,after);
  const another={...after.ideas[0],id:'new-in-library',body:'from global card library'};
  after.ideas.push(another);
  replayBoardChange(after,change,false);
  assert.equal(after.ideas[0].body,initial.ideas[0].body);
  assert.equal(after.ideas.at(-1)?.body,'from global card library');
  replayBoardChange(after,change,true);
  after.ideas[0].body='edited elsewhere';
  assert.throws(()=>replayBoardChange(after,change,false),/新的修改/);
  assert.equal(after.ideas[0].body,'edited elsewhere');
});

test('moving a subboard preserves its layout and rejects cycles; deleting it retains the cards and lifts its children',()=>{
  const data=seed();
  const first=createWhiteboard(data,projectId,undefined,'资料');
  const peer=createWhiteboard(data,projectId,undefined,'论文');
  const leaf=createWhiteboard(data,projectId,first.id,'比较');
  const idea=data.ideas[0];
  const here=placeNode(data,projectId,{kind:'idea',id:idea.id},first.id);
  const below=placeNode(data,projectId,here.ref,leaf.id);
  const resource=placeNode(data,projectId,{kind:'resource',id:'I05'},first.id);
  const relation={...data.relations[0],id:'nested-relation',from:here.ref,to:resource.ref};
  data.relations.push(relation);
  data.edgeBindings.push({id:'nested-binding',relationId:relation.id,sourceNodeId:here.id,targetNodeId:resource.id});
  data.boardViews.push({projectId,boardId:first.id,x:18,y:29,zoom:.85,selectedNodeIds:[here.id],mode:'preview',view:'board'});
  assert.throws(()=>moveWhiteboard(data,projectId,first.id,leaf.id),/子白板/);
  assert.throws(()=>moveWhiteboard(data,projectId,first.id,first.id),/自己/);
  renameWhiteboard(data,projectId,first.id,'新标题');
  moveWhiteboard(data,projectId,first.id,peer.id);
  assert.deepEqual(whiteboardPath(data,projectId,leaf.id).map(p=>p.title),['日用品广告研究','论文','新标题','比较']);
  assert.ok(data.boardViews.some(v=>v.boardId===first.id && v.zoom===.85));
  deleteWhiteboard(data,projectId,first.id);
  assert.ok(!data.boardViews.some(v=>v.boardId===first.id));
  assert.deepEqual(whiteboardPath(data,projectId,leaf.id).map(p=>p.title),['日用品广告研究','论文','比较']);
  assert.ok(data.boardNodes.includes(below));
  assert.ok(!data.boardNodes.includes(here));
  assert.ok(!data.edgeBindings.some(e=>e.id==='nested-binding'));
  assert.ok(data.ideas.includes(idea) && data.relations.includes(relation));
  assert.ok(data.projectMembers.some(m=>m.ref.id===idea.id));
});

test('editing the shared note updates placements on active boards and preserves cited historical versions',()=>{
  const data=seed(),original=data.boardNodes.find(n=>n.ref.kind==='note')!;
  const note=data.notes.find(n=>n.id===original.ref.id)!;
  const board=createWhiteboard(data,projectId,undefined,'摘录');
  const placed=placeNode(data,projectId,original.ref,board.id);
  const archivedNode={...placed,id:'old',projectId:'project-archived',boardId:undefined};
  data.boardNodes.push(archivedNode);
  const before=note.currentRevision;
  const saved=commitData(data,d=>{
    const editing=d.notes.find(n=>n.id===note.id)!;
    editing.currentRevision++;
    editing.revisions.push({...editing.revisions.at(-1)!,revision:editing.currentRevision,body:'两块白板均可见'});
  },()=>{});
  for(const id of [original.id,placed.id])assert.equal(saved.boardNodes.find(n=>n.id===id)!.ref.revision,before+1);
  assert.equal(saved.boardNodes.find(n=>n.id==='old')!.ref.revision,before);
  assert.equal(saved.projectMembers.find(m=>m.projectId===projectId&&m.ref.id===note.id)!.ref.revision,before);
});

test('undoing creation never removes the original after another board starts using the card',async()=>{
  const {boardChanges,replayBoardChange}=await import('../src/board-history');
  const initial=seed(),after=structuredClone(initial);
  const idea={...after.ideas[0],id:'new-idea',projectId};
  after.ideas.push(idea);
  const first=placeNode(after,projectId,{kind:'idea',id:idea.id});
  const change=boardChanges(initial,after);
  const child=createWhiteboard(after,projectId,undefined,'另一块白板');
  const duplicate=placeNode(after,projectId,first.ref,child.id);
  assert.throws(()=>replayBoardChange(after,change,false),/无法撤销/);
  assert.ok(after.ideas.includes(idea) && after.boardNodes.includes(duplicate));
});

test('a child tile avoids existing cards, follows reparenting, and old hierarchies receive persistent layout',async()=>{
  const {childBoardTiles,upgradeWhiteboardLayout}=await import('../src/board-layout');
  const data=seed();
  const first=createWhiteboard(data,projectId,undefined,'专题');
  const second=createWhiteboard(data,projectId,undefined,'比较');
  const rects=childBoardTiles(data,projectId);
  assert.equal(rects.length,2);
  const overlaps=(a:{x:number;y:number;width:number;height:number},b:typeof a)=>a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y;
  assert.ok(!overlaps(rects[0],rects[1]));
  for(const tile of rects)assert.ok(data.boardNodes.filter(n=>n.projectId===projectId).every(n=>!overlaps(tile,n)));
  Object.assign(first,{x:-980,y:350});
  assert.equal(childBoardTiles(JSON.parse(JSON.stringify(data)),projectId).find(t=>t.board.id===first.id)!.x,-980);
  moveWhiteboard(data,projectId,first.id,second.id);
  assert.deepEqual(childBoardTiles(data,projectId).map(t=>t.board.id),[second.id]);
  assert.equal(childBoardTiles(data,projectId,second.id)[0].board.id,first.id);
  delete first.x;delete first.y;
  const upgraded=upgradeWhiteboardLayout(data);
  assert.ok(upgraded!==data && upgraded.whiteboards?.every(b=>Number.isFinite(b.x) && Number.isFinite(b.y)));
  assert.equal(upgradeWhiteboardLayout(upgraded),upgraded);
});
