import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData, SourceAnchor} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import {boardNoteFace} from '../src/board-note-face';

function example() {
  const data=structuredClone(fixtures) as AppData;
  const note=data.notes.find(n=>n.id==='note-demo-01')!;
  const ref={kind:'note' as const,id:note.id};
  const revision=note.revisions[0];
  const anchor=data.anchors.find(a=>a.id===revision.anchorIds[0])!;
  const resource=data.resources.find(r=>r.id===anchor.resourceId)!;
  return {data,note,ref,revision,anchor,resource};
}

test('带标题的文字、PDF、图片和视频笔记同时保留首段、多行观察和对应来源',()=>{
  const {data,note,ref,revision,anchor,resource}=example();
  const written='瓶身的剪影靠左。\n右侧的竖排商标更醒目。';
  note.title='保温瓶广告的画面与文字';revision.body=written;
  const base={resourceId:resource.id,resourceVersionId:resource.versionId,id:anchor.id,isDemo:true};
  const samples:SourceAnchor[]=[
    {...base,kind:'text',paragraphId:'paragraph-1',quote:'广告强调长期保温。'},
    {...base,kind:'pdf',page:2,selection:{rects:[{x:.1,y:.2,width:.3,height:.1}],quote:'图中商标居右。'}},
    {...base,kind:'image',x:.1,y:.1,width:.5,height:.7},
    {...base,kind:'video',startSec:2,endSec:3},
  ];
  const index=data.anchors.findIndex(a=>a.id===anchor.id);
  for(const sample of samples){
    data.anchors[index]=sample;
    const face=boardNoteFace(data,ref)!;
    assert.equal(face.title,note.title);
    assert.equal(face.body,written);
    assert.equal(face.source?.anchor,sample);
    assert.ok(face.location);
    assert.equal(face.quote,sample.kind==='text'?sample.quote:sample.kind==='pdf'?sample.selection?.quote:undefined);
  }
});

test('手写题名和旧的32字题名不会截掉正文首行，明确固定的版本不读入最新版本',()=>{
  const {data,note,ref,revision}=example();
  const long='这是较长的第一段，观察瓶身的剪影、画面的边缘以及商标文字在整幅广告中的相互位置。';
  revision.body=long+'\n再看竖排的字号。';
  note.quickResourceId=data.resources[0].id;
  note.currentRevision=2;note.revisions.push({...revision,revision:2,body:'新版本的正文'});
  const pinned={...ref,revision:1};
  for(const title of ['这是较长的第一段',Array.from(long).slice(0,32).join('')]){
    note.title=title;
    const face=boardNoteFace(data,pinned)!;
    assert.equal(face.title,title);
    assert.equal(face.body,revision.body);
  }
  assert.equal(boardNoteFace(data,ref)?.body,'新版本的正文');
  assert.equal(boardNoteFace(data,{...ref,revision:99}),undefined);
  note.title='第一行是我自己写的标题';revision.body=note.title;
  assert.equal(boardNoteFace(data,pinned)?.body,'');
  revision.body+='\n第二行还有观察。';
  assert.equal(boardNoteFace(data,pinned)?.body,revision.body);
});

test('纯摘录与正文中的原文不重复排印，有正文的自动摘录题名保留回源入口',()=>{
  const {data,note,ref,revision,anchor}=example();
  assert.ok(anchor.kind==='text');
  anchor.quote='这段较长的原文用来检查旧笔记的自动题名。它在第三十二个字符之后仍有可供阅读的文字。';
  note.title=Array.from(anchor.quote).slice(0,32).join('');revision.body='';
  assert.equal(boardNoteFace(data,ref)?.title,note.title);
  assert.equal(boardNoteFace(data,ref)?.quote,anchor.quote);
  revision.body='同一品牌在两个版次的署名布局不同。';
  const annotated=boardNoteFace(data,ref)!;
  assert.equal(annotated.title,note.title);
  assert.equal(annotated.body,revision.body);
  assert.equal(annotated.source?.anchor,anchor);
  assert.equal(annotated.quote,anchor.quote);
  note.title='';revision.body='';
  const untitled=boardNoteFace(data,ref)!;
  assert.equal(untitled.title,'');
  assert.equal(untitled.quote,anchor.quote);
  assert.equal(untitled.source?.anchor,anchor);
  note.title='对照两处引文';revision.body='我的批注\n'+anchor.quote;
  assert.equal(boardNoteFace(data,ref)?.quote,undefined);
});

test('私有来源不暴露其自动题名、引文或缩略图，其他可见锚点和作者撰写的正文仍能显示',()=>{
  const {data,note,ref,revision,anchor,resource}=example();
  assert.ok(anchor.kind==='text');
  anchor.quote='仅有权限的读者可见的原文';
  note.title=anchor.quote;revision.body='自己记录的分段观察。';
  resource.visibility='private';resource.ownerId='other-owner';
  const privateFace=boardNoteFace(data,ref)!;
  assert.equal(privateFace.title,'摘录');
  assert.equal(privateFace.body,revision.body);
  assert.equal(privateFace.source,undefined);
  assert.equal(privateFace.quote,undefined);
  assert.ok(!JSON.stringify(privateFace).includes(anchor.quote));
  revision.anchorIds.push('anchor-image-01');
  assert.equal(boardNoteFace(data,ref)?.source?.anchor.kind,'image');
  resource.visibility='public';resource.access='restricted';
  assert.equal(boardNoteFace(data,ref)?.source?.anchor.kind,'image');
  note.ownerId='different-user';
  assert.equal(boardNoteFace(data,ref),undefined);
});
