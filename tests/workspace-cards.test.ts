import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {placeNode} from '../src/store';
import {workspaceCards,isWorkspaceCardTrashed,updateCardTrash,addTagProperty,setTagValue,createTag,toggleCardTag,cardKey,mentionMarkup,cardMentions,displayCardBody,saveWorkspaceText,newWorkspaceNote} from '../src/workspace-cards';

function seed(){return structuredClone(fixture) as AppData;}
test('卡片库按身份合并个人库、项目、研究卡与笔记，并检查来源可见性',()=>{
  const d=seed(),allowed=workspaceCards(d),owner=d.session.userId!;
  assert.ok(allowed.some(c=>c.ref.id==='I05'));
  assert.ok(allowed.some(c=>c.ref.kind==='idea'));
  assert.equal(new Set(allowed.map(c=>cardKey(c.ref))).size,allowed.length);
  const resource=d.resources.find(r=>r.id==='I05')!;
  resource.visibility='private';resource.ownerId='someone-else';
  assert.equal(workspaceCards(d).some(c=>c.ref.id==='I05'),false);
  d.notes.push({...d.notes.find(n=>n.ownerId===owner)!,ownerId:'other',id:'someone-elses-note'});
  assert.equal(workspaceCards(d).some(c=>c.ref.id==='someone-elses-note'),false);
});
test('同一天的日记按用户唯一，共享研究笔记更新时保留原文锚点、旧版及双向提及 ID',()=>{
  const d=seed(),day='2026-11-30',time=day+'T12:00:00+08:00';
  const today=newWorkspaceNote(d,'journal-a',time,day,'初稿',day);
  const again=newWorkspaceNote(d,'journal-b',time,day,'',day);
  assert.deepEqual(today,again);
  const excerpt=workspaceCards(d).find(c=>c.anchors.length)!;
  const note=d.notes.find(n=>n.id===excerpt.ref.id)!;
  const previous=structuredClone(note.revisions.at(-1)!);
  const journal=workspaceCards(d).find(c=>c.ref.id===today.id)!;
  const text='观察 '+mentionMarkup(journal);
  saveWorkspaceText(d,excerpt.ref,'保存后的题名',text,time);
  assert.equal(note.currentRevision,previous.revision+1);
  assert.deepEqual(note.revisions.at(-2),previous);
  assert.deepEqual(note.revisions.at(-1)!.anchorIds,previous.anchorIds);
  assert.deepEqual(cardMentions(text),[today]);
  assert.equal(displayCardBody(text),'观察 @'+day);
});
test('标签不区分字母大小写，按卡片身份去重，用户间相互隔离',()=>{
  const d=seed(),ref=workspaceCards(d)[0].ref;
  const tag=createTag(d,'one','  Design  ');
  assert.equal(createTag(d,'two','design').id,tag.id);
  toggleCardTag(d,tag.id,ref);
  assert.deepEqual(tag.cards,[{kind:ref.kind,id:ref.id}]);
  toggleCardTag(d,tag.id,{...ref,revision:2});
  assert.equal(tag.cards.length,0);
  d.session.userId='another';
  assert.throws(()=>toggleCardTag(d,tag.id,ref));
  assert.equal(createTag(d,'another-tag','Design').id,'another-tag');
});

test('标签表格与看板复用属性值，移出标签后清理属性，读取旧数据无需迁移',()=>{
  const d=seed(),ref=workspaceCards(d)[0].ref;
  const tag=createTag(d,'t','广告研究');
  toggleCardTag(d,tag.id,ref);
  addTagProperty(d,tag.id,'status','状态','select',['待阅读',' 已读 ','待阅读']);
  addTagProperty(d,tag.id,'comment','备注','text',[]);
  assert.deepEqual(tag.properties?.[0].options,['待阅读','已读']);
  setTagValue(d,tag.id,ref,'status','待阅读');
  setTagValue(d,tag.id,ref,'status','已读');
  assert.throws(()=>setTagValue(d,tag.id,ref,'status','未知'));
  setTagValue(d,tag.id,ref,'comment','横向对比标题');
  assert.deepEqual(tag.values?.map(v=>[v.propertyId,v.value]),[['status','已读'],['comment','横向对比标题']]);
  setTagValue(d,tag.id,ref,'status','');
  assert.equal(tag.values?.length,1);
  toggleCardTag(d,tag.id,ref);
  assert.deepEqual(tag.values,[]);
  assert.throws(()=>setTagValue(d,tag.id,ref,'comment','已移除'));
  d.session.userId='another';
  assert.throws(()=>addTagProperty(d,tag.id,'another-owner','作者','text',[]));
});

test('移入回收站与恢复只改变卡片标记，日记日期、节点位置、版本、标签和来源均可原样取回',()=>{
  const d=seed(),day='2026-11-19',time=day+'T12:00:00+08:00';
  const ref=newWorkspaceNote(d,'journal-a',time,day,'记录。',day);
  const tag=createTag(d,'research','广告研究');
  toggleCardTag(d,tag.id,ref);
  placeNode(d,'project-demo-01',ref);
  const before=structuredClone(d);
  updateCardTrash(d,ref,time);
  assert.ok(isWorkspaceCardTrashed(d,ref));
  assert.equal(workspaceCards(d).some(c=>c.ref.id===ref.id),false);
  assert.deepEqual(workspaceCards(d,'trash').map(c=>c.ref),[ref]);
  assert.throws(()=>placeNode(d,'project-empty',ref),/恢复/);
  assert.throws(()=>saveWorkspaceText(d,ref,'新标题','正文',time),/恢复/);
  assert.throws(()=>newWorkspaceNote(d,'journal-b',time,day,'另写一篇',day),/恢复/);
  updateCardTrash(d,ref,null);
  assert.deepEqual(d,before);
  assert.deepEqual(newWorkspaceNote(d,'journal-c',time,day,'',day),ref);
  const excerpt=workspaceCards(d).find(c=>c.anchors.length)!;
  updateCardTrash(d,excerpt.ref,time);updateCardTrash(d,excerpt.ref,null);
  assert.deepEqual(d,before);
});
test('只允许所有者移入或恢复卡片，来源资料和归档研究卡保持只读',()=>{
  const d=seed(),date='2026-11-30T10:00:00Z',ref={kind:'idea' as const,id:d.ideas[0].id};
  assert.throws(()=>updateCardTrash(d,{kind:'resource',id:'I05'},date),/只读/);
  updateCardTrash(d,ref,date);
  const owner=d.session.userId;
  d.session.userId='someone-else';
  assert.equal(workspaceCards(d,'trash').length,0);
  assert.throws(()=>updateCardTrash(d,ref,null),/只读/);
  d.session.userId=owner;
  const project=d.projects.find(p=>p.id===d.ideas[0].projectId)!;
  project.status='archived';
  assert.throws(()=>updateCardTrash(d,ref,null),/只读/);
  project.status='active';updateCardTrash(d,ref,null);
  assert.equal(isWorkspaceCardTrashed(d,ref),false);
});
