import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData} from '../contracts/domain';
import seed from '../contracts/fixtures.json';
import {readReleaseDraft,upgradeReleaseCopy} from '../src/release-copy';
import {makeTextSelection,resolveTextAnchor} from '../src/text-anchors';

function previousWorkspace(){
  const data=structuredClone(seed) as AppData;
  delete data.releaseCopyVersion;
  data.projects[0].title='日用品广告研究（演示项目）';
  data.notes[0].title='阅读位置能否准确恢复（演示笔记）';
  data.notes[0].revisions[0].body='这是针对合成文本的摘录练习，不是史料结论。';
  data.researchPlans[0].sections.topic.body=data.projects[0].title;
  data.savedQueries[0].rules[1].value='合成';
  const content=data.contents[0];
  if(content.kind!=='text')throw new Error('Missing original text');
  content.warning='合成文本，仅测试阅读、摘录和原文定位。';
  content.paragraphs[0].text='这是一段用于低保真交互测试的合成文本，不是历史文献原文。研究者可以选中这句话，创建笔记，并在下一次打开时返回同一段落。';
  content.paragraphs[1].text='演示问题：当用户把资料加入项目后，是否能够在工作版与文件列表中找到同一份资料？这里描述的是产品测试任务，不是研究结论。';
  return {data,content};
}

test('正式版预置文案和旧版升级结果一致，重复读取不改动数据',()=>{
  const {data}=previousWorkspace();
  const before=structuredClone(data);
  const next=upgradeReleaseCopy(data);
  assert.deepEqual(next,seed);
  assert.deepEqual(data,before);
  assert.equal(upgradeReleaseCopy(next),next);
  assert.doesNotMatch(JSON.stringify(next),/演示|低保真|任务包|模拟|示例|测试|合成/);
  const content=next.contents[0], anchor=next.anchors[0];
  assert.ok(content.kind==='text' && anchor.kind==='text');
  assert.equal(resolveTextAnchor(content.paragraphs,anchor)?.[0].start,28);
});

test('自定义题名、笔记修订、研究计划、检索策略和有相同文字的其他项目保持原样',()=>{
  const {data,content}=previousWorkspace();
  const custom={...data.projects[0],id:'mine'};
  data.projects.push(custom);
  data.projects[0].title='我的研究';
  data.notes[0].title='自己的标题';
  data.notes[0].revisions.push({...data.notes[0].revisions[0],revision:2,body:'我的笔记中提到演示活动。'});
  data.notes[0].currentRevision=2;
  data.researchPlans[0].sections.topic.body='我写的题目';
  data.savedQueries[0].rules[0].value='合成材料';
  content.paragraphs[1].text='自定义正文';
  const next=upgradeReleaseCopy(data);
  assert.deepEqual(next.projects,data.projects);
  assert.equal(next.notes[0].title,data.notes[0].title);
  assert.deepEqual(next.notes[0].revisions[1],data.notes[0].revisions[1]);
  assert.deepEqual(next.researchPlans,data.researchPlans);
  assert.deepEqual(next.savedQueries,data.savedQueries);
  assert.ok(next.contents[0].kind==='text' && next.contents[0].paragraphs[1].text==='自定义正文');
});

test('旧跨段摘录继续指向对应的原文，未涉及的资料可正常更新',()=>{
  const {data,content}=previousWorkspace();
  const range=makeTextSelection(content.paragraphs,'para-1',10,'para-2',15)!;
  data.anchors.push({id:'mine',resourceId:content.resourceId,resourceVersionId:content.versionId,kind:'text',isDemo:true,...range});
  const next=upgradeReleaseCopy(data);
  const result=next.contents[0];
  assert.equal(result.kind,'text');
  assert.deepEqual(resolveTextAnchor(result.paragraphs,range),resolveTextAnchor(content.paragraphs,range));
  assert.deepEqual(next.anchors,data.anchors);
  assert.equal(next.notes[0].title,seed.notes[0].title);
});

test('恢复暂存草稿只更新原有字段，保留手写内容',()=>{
  const {data}=previousWorkspace();
  const draft={title:data.notes[0].title,body:'我的未保存内容'};
  const raw=JSON.stringify(draft);
  assert.deepEqual(readReleaseDraft('note-note-demo-01-',raw),{...draft,title:seed.notes[0].title});
  assert.deepEqual(readReleaseDraft('note-my-own-',raw),draft);
  const plan=data.researchPlans[0];
  plan.sections.question.body='新问题';
  assert.deepEqual(readReleaseDraft('plan-project-demo-01-',JSON.stringify(plan)),upgradeReleaseCopy(data).researchPlans[0]);
});

test('内置导入任务更新预览，保留同名本地文件和自行校对的标题',()=>{
  const {data}=previousWorkspace();
  const job={id:'source',targetProjectId:null,state:'review' as const,fileName:'演示导入材料.txt',blobKey:null,resourceId:null,error:null,recognitionIsMock:true};
  data.importJobs.push(job,{...job,id:'user',recognitionIsMock:false});
  const next=upgradeReleaseCopy(data);
  assert.equal(next.importJobs[0].fileName,'导入练习.txt');
  assert.deepEqual(next.importJobs[1],data.importJobs[1]);
  const entries={source:{title:'自行编辑',digest:'synthetic-review',text:'合成演示导入材料。此句只用于验证本地导入和来源定位，不是历史史料。'},user:{title:'演示导入材料',text:'手写内容'}};
  const result=readReleaseDraft<typeof entries>('import-metadata-',JSON.stringify(entries));
  assert.equal(result.source.title,entries.source.title);
  assert.doesNotMatch(result.source.text,/演示/);
  assert.deepEqual(result.user,entries.user);
});
