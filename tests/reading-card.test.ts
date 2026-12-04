import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData,SourceAnchor} from '../contracts/domain';
import {excerptTitle,readingCardRef} from '../src/reading-card';
import {commitData,placeNode} from '../src/store';

const data=()=>structuredClone(fixture) as AppData;
const draft={title:'相同引文',body:'我的观察',type:'interpretation',ai:false};
const pid='project-empty';

test('重复选择同一处原文和观察复用卡片，同文异处分别定位',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-TEXT')!;
  const a:SourceAnchor={id:'new-anchor',isDemo:true,resourceId:r.id,resourceVersionId:r.versionId,kind:'text',paragraphId:'p1',startOffset:0,endOffset:2,quote:'设计'};
  const first=placeNode(d,pid,readingCardRef(d,pid,r,a,draft));
  const same=placeNode(d,pid,readingCardRef(d,pid,r,{...a,id:'another-selection'},draft));
  assert.equal(same.id,first.id);
  // The researcher dragged their first card to what used to be the next default slot.
  Object.assign(first,{x:350,y:60});
  const elsewhere=placeNode(d,pid,readingCardRef(d,pid,r,{...a,id:'different',paragraphId:'p2'},draft));
  assert.notEqual(elsewhere.ref.id,first.ref.id);
  assert.ok(elsewhere.x+elsewhere.width<=first.x || elsewhere.x>=first.x+first.width ||
    elsewhere.y+elsewhere.height<=first.y || elsewhere.y>=first.y+first.height);
  assert.equal(d.notes.find(n=>n.id===first.ref.id)?.revisions[0].body,draft.body);
  assert.deepEqual(d.notes.find(n=>n.id===elsewhere.ref.id)?.revisions[0].anchorIds,['different']);
});

test('以选区直接存卡保留原坐标，不要求填写观察；存储失败时不留下空白笔记',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-IMAGE')!;
  const a:SourceAnchor={id:'crop',isDemo:true,kind:'image',resourceId:r.id,resourceVersionId:r.versionId,x:.2,y:.3,width:.4,height:.1};
  const place=(state:AppData)=>placeNode(state,pid,readingCardRef(state,pid,r,a,{title:'',body:'',type:'observation',ai:false}));
  const original=JSON.stringify(d);
  assert.throws(()=>commitData(d,place,()=>{throw Error('quota');}),/quota/);
  assert.equal(JSON.stringify(d),original);
  const node=place(d);
  const note=d.notes.find(n=>n.id===node.ref.id)!;
  assert.ok(note.title);
  assert.deepEqual(d.anchors.find(source=>source.id===note.revisions[0].anchorIds[0]),a);
  assert.equal(note.revisions[0].body,'');
});

test('全屏选段直接放上白板保留研究者的题名与笔记，无题名才从原文取名',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-TEXT')!;
  const anchor:SourceAnchor={id:'text-clip',isDemo:true,kind:'text',resourceId:r.id,resourceVersionId:r.versionId,
    paragraphId:'p1',startOffset:6,endOffset:45,quote:'  关于品牌的\n一段原文。'};
  const noteDraft={...draft,title:'',body:'  在此比较版面层次。  '};
  const unnamed=readingCardRef(d,pid,r,anchor,noteDraft);
  const note=d.notes.find(n=>n.id===unnamed.id)!;
  assert.deepEqual(note.revisions[0].anchorIds,[anchor.id]);
  assert.equal(note.title,'关于品牌的 一段原文。');
  assert.equal(note.revisions[0].body,'在此比较版面层次。');
  const reselected={...anchor,id:'same-clip-new-id'};
  assert.deepEqual(readingCardRef(d,pid,r,reselected,noteDraft),unnamed);
  assert.throws(()=>readingCardRef(d,pid,r,{...anchor,paragraphId:'other'},undefined,note.id),/无法访问/);

  const titled=readingCardRef(d,pid,r,anchor,{...draft,title:'只命名这条摘录',body:''});
  assert.equal(d.notes.find(n=>n.id===titled.id)?.title,'只命名这条摘录');
  assert.equal(d.notes.find(n=>n.id===titled.id)?.revisions[0].body,'');
});

test('以前使用正文自动命名的笔记仍能复用，新选区的自动标题来自材料',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-IMAGE')!;
  const anchor:SourceAnchor={id:'legacy-crop',kind:'image',isDemo:true,resourceId:r.id,resourceVersionId:r.versionId,x:.1,y:.2,width:.5,height:.6};
  const noteDraft={...draft,title:'',body:'这是一个长度超过二十四个字的观察。\n第二行比较包装如何影响读者辨认商品。'};
  const old=readingCardRef(d,pid,r,anchor,noteDraft);
  const note=d.notes.find(n=>n.id===old.id)!;
  note.title=Array.from(noteDraft.body).slice(0,24).join('');
  assert.deepEqual(readingCardRef(d,pid,r,{...anchor,id:'reselected'},noteDraft),old);
  const fresh=readingCardRef(d,pid,r,{...anchor,id:'other-crop',x:.2},noteDraft);
  assert.notEqual(fresh.id,old.id);
  assert.match(d.notes.find(n=>n.id===fresh.id)!.title,/ · 局部摘录$/);
  assert.match(excerptTitle(r,{...anchor,x:0,y:0,width:1,height:1}),/ · 整图$/);
});
