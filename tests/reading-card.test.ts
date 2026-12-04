import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData,SourceAnchor} from '../contracts/domain';
import {readingCardRef} from '../src/reading-card';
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
  assert.equal(note.title,'');
  assert.deepEqual(d.anchors.find(source=>source.id===note.revisions[0].anchorIds[0]),a);
  assert.equal(note.revisions[0].body,'');
});

test('全屏选段放上白板保留研究者的题名与笔记，空标题保持为空',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-TEXT')!;
  const anchor:SourceAnchor={id:'text-clip',isDemo:true,kind:'text',resourceId:r.id,resourceVersionId:r.versionId,
    paragraphId:'p1',startOffset:6,endOffset:45,quote:'  关于品牌的\n一段原文。'};
  const noteDraft={...draft,title:'',body:'  在此比较版面层次。  '};
  const unnamed=readingCardRef(d,pid,r,anchor,noteDraft);
  const note=d.notes.find(n=>n.id===unnamed.id)!;
  assert.deepEqual(note.revisions[0].anchorIds,[anchor.id]);
  assert.equal(note.title,'');
  assert.equal(note.revisions[0].body,'在此比较版面层次。');
  const reselected={...anchor,id:'same-clip-new-id'};
  assert.deepEqual(readingCardRef(d,pid,r,reselected,noteDraft),unnamed);
  assert.throws(()=>readingCardRef(d,pid,r,{...anchor,paragraphId:'other'},undefined,note.id),/无法访问/);

  const titled=readingCardRef(d,pid,r,anchor,{...draft,title:'只命名这条摘录',body:''});
  assert.equal(d.notes.find(n=>n.id===titled.id)?.title,'只命名这条摘录');
  assert.equal(d.notes.find(n=>n.id===titled.id)?.revisions[0].body,'');
});

test('同一选区的命名笔记通过 ID 复用，留空题名独立保存并复用原位',()=>{
  const d=data(),r=d.resources.find(r=>r.id==='DEMO-IMAGE')!;
  const anchor:SourceAnchor={id:'legacy-crop',kind:'image',isDemo:true,resourceId:r.id,resourceVersionId:r.versionId,x:.1,y:.2,width:.5,height:.6};
  const noteDraft={...draft,title:'',body:'这是一个长度超过二十四个字的观察。\n第二行比较包装如何影响读者辨认商品。'};
  const old=readingCardRef(d,pid,r,anchor,noteDraft);
  const note=d.notes.find(n=>n.id===old.id)!;
  note.title=Array.from(noteDraft.body).slice(0,24).join('');
  const legacyTitle=note.title;
  assert.deepEqual(readingCardRef(d,pid,r,anchor,undefined,note.id),old);
  assert.deepEqual(readingCardRef(d,pid,r,anchor,{...noteDraft,title:legacyTitle}),old);
  const blank=readingCardRef(d,pid,r,{...anchor,id:'reselected'},noteDraft);
  assert.notEqual(blank.id,old.id);
  assert.equal(note.title,legacyTitle);
  assert.equal(d.notes.find(n=>n.id===blank.id)!.title,'');
  assert.deepEqual(readingCardRef(d,pid,r,anchor,{...noteDraft,title:'   '}),blank);
  const fresh=readingCardRef(d,pid,r,{...anchor,id:'other-crop',x:.2},noteDraft);
  assert.notEqual(fresh.id,old.id);
  assert.equal(d.notes.find(n=>n.id===fresh.id)!.title,'');
});
