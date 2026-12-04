import {readFile} from 'node:fs/promises';
import {chromium, expect} from '@playwright/test';

const base=process.env.APP_BASE_URL||'http://127.0.0.1:5188';
const board=base+'/me/projects/project-demo-01/archive?view=board';
const storeKey='literature-center:v1:data';
const sample=JSON.parse(await readFile(new URL('../contracts/fixtures.json',import.meta.url)));
for(const resourceId of ['B01','V01']) {
  const ref={kind:'resource',id:resourceId};
  sample.boardNodes.push({...sample.boardNodes[0],id:'source-'+resourceId,x:850,y:resourceId==='B01'?10:280,ref});
  sample.projectMembers.push({...sample.projectMembers[0],id:'member-'+resourceId,ref});
}
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.addInitScript(({key,fixture})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
  },{key:storeKey,fixture:sample});
  const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storeKey);
  const open=(id,mode='deep')=>page.goto(board+'&mode='+mode+'&focusNodeId='+id);
  const reader=page.getByTestId('reader-content');
  const composer=page.locator('.board-reading-clip');
  const observation=composer.getByRole('textbox',{name:'笔记正文',exact:true});
  const save=composer.getByRole('button',{name:'保存摘录',exact:true});
  const place=composer.getByRole('button',{name:'放到白板',exact:true});
  const activeNote=(d,body)=>d.notes.find(n=>n.revisions.at(-1).body===body);

  await open('source-B01');
  await expect(reader).toHaveAttribute('data-content-kind','pdf');
  await expect(observation).toHaveCount(0);
  await reader.getByRole('button',{name:'下一页'}).click();
  await expect(reader.getByRole('button',{name:'摘录本页'})).toBeEnabled();
  await reader.getByRole('button',{name:'放大',exact:true}).click();
  await reader.getByRole('button',{name:'框选段落'}).click();
  const box=reader.getByTestId('pdf-box-tool');
  const rect=await box.boundingBox();
  await page.mouse.move(rect.x+70,rect.y+80);
  await page.mouse.down();
  await page.mouse.move(rect.x+250,rect.y+150,{steps:10});
  await page.mouse.up();
  await reader.getByRole('button',{name:'摘录选段'}).click();
  await expect(observation).toBeFocused();
  await composer.getByRole('textbox',{name:/^卡片标题/}).fill('产品图版的轮廓');
  await observation.fill('第 2 页图版中的产品轮廓。');
  await composer.getByRole('button',{name:'收起摘录'}).click();
  await expect(reader.locator('.pdf-zoom')).toHaveText('125%');
  await expect(reader.getByTestId('anchor-highlight')).toHaveCount(0);
  await page.locator('.focus-resource-excerpts summary').click();
  await page.getByRole('button',{name:/继续草稿/}).click();
  await expect(observation).toHaveValue('第 2 页图版中的产品轮廓。');
  await page.evaluate(key=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if(this===localStorage&&k===key)throw new DOMException('No remaining space','QuotaExceededError');
      original.call(this,k,v);
    };
  },storeKey);
  await save.click();
  await expect(composer.getByRole('alert')).toBeVisible();
  await expect(observation).toHaveValue('第 2 页图版中的产品轮廓。');
  await page.reload();
  await expect(observation).toHaveValue('第 2 页图版中的产品轮廓。');
  await save.click();
  await expect(composer.getByText('已保存的摘录')).toBeVisible();
  const d=await state();
  const note=activeNote(d,'第 2 页图版中的产品轮廓。');
  const sourceAnchor=d.anchors.find(a=>a.id===note.revisions.at(-1).anchorIds[0]);
  expect(sourceAnchor.resourceId).toBe('B01');
  expect(sourceAnchor.kind).toBe('pdf');
  expect(sourceAnchor.page).toBe(2);
  expect(sourceAnchor.selection.rects[0].width).toBeGreaterThan(0.1);
  expect(d.boardNodes.some(n=>n.ref.id===note.id)).toBe(false);
  await expect(composer.getByRole('link',{name:'编辑笔记'})).toHaveAttribute('href',new RegExp('/me/notes/'+note.id));
  await place.click();
  const card=page.getByRole('button',{name:'选择节点 '+note.title,exact:true});
  await expect(card).toHaveAttribute('aria-pressed','true');
  await card.press('Enter');
  const editor=page.getByRole('textbox',{name:'卡片正文',exact:true});
  await editor.fill('图版以产品轮廓引导视线。');
  await editor.press('Control+Enter');
  await expect.poll(async()=>(await state()).notes.find(n=>n.id===note.id).currentRevision).toBe(2);
  expect((await state()).notes.find(n=>n.id===note.id).revisions.at(-1).anchorIds).toEqual([sourceAnchor.id]);
  await open('source-B01','look');
  await expect(reader.getByRole('button',{name:'摘录选段'})).toHaveCount(0);
  await page.locator('.focus-resource-excerpts summary').click();
  await page.locator('.focus-resource-excerpts').getByRole('button',{name:note.title,exact:true}).click();
  await expect(composer).toContainText('图版以产品轮廓引导视线。');
  await expect(reader.getByTestId('anchor-highlight')).toBeVisible();
  await expect(observation).toHaveCount(0);

  await open('source-V01');
  await expect(reader).toHaveAttribute('data-content-kind','video_timeline');
  await expect(observation).toHaveCount(0);
  const video=reader.locator('video');
  const seek=async time=>{
    await video.evaluate((el,t)=>{el.currentTime=t;},time);
    await expect.poll(()=>video.evaluate(el=>!el.seeking&&el.currentTime)).toBe(time);
  };
  await expect(reader.getByRole('button',{name:'摘录此刻'})).toBeEnabled();
  await seek(2);
  await reader.getByRole('button',{name:'标记片段'}).click();
  await seek(5);
  await reader.getByRole('button',{name:'摘录此片段'}).click();
  await expect(observation).toHaveValue('');
  await place.click();
  const videoState=await state();
  const clip=videoState.anchors.find(a=>a.resourceId==='V01'&&a.kind==='video'&&a.startSec===2&&a.endSec===5);
  expect(clip).toBeTruthy();
  const videoNote=videoState.notes.find(n=>n.revisions.at(-1).anchorIds.includes(clip.id));
  expect(videoNote.revisions.at(-1).body).toBe('');
  expect(videoState.boardNodes.filter(n=>n.ref.id===videoNote.id)).toHaveLength(1);
  await open('source-V01','look');
  await expect(reader.getByRole('button',{name:'摘录此刻'})).toHaveCount(0);
  await expect(reader.getByRole('button',{name:'标记片段'})).toHaveCount(0);
  await expect(reader.getByRole('combobox',{name:'播放速度'})).toBeVisible();

  await open('node-2');
  await reader.getByRole('button',{name:'摘录整图'}).click();
  await observation.fill('海报中的左右构图。');
  await page.reload();
  await expect(observation).toHaveValue('海报中的左右构图。');
  const panelBounds=await page.locator('.board-focus-body').boundingBox();
  for(const button of [save,place]) {
    const bounds=await button.boundingBox();
    expect(bounds.y+bounds.height).toBeLessThanOrEqual(panelBounds.y+panelBounds.height);
  }
  await page.evaluate(key=>{
    const archived=JSON.parse(localStorage.getItem(key));
    archived.projects.find(p=>p.id==='project-demo-01').status='archived';
    localStorage.setItem(key,JSON.stringify(archived));
  },storeKey);
  await open('node-2');
  await expect(page.locator('.focus-resource')).toHaveAttribute('data-readonly','true');
  await expect(reader.getByRole('button',{name:'摘录整图'})).toHaveCount(0);
  await expect(reader.getByRole('button',{name:'放大图片'})).toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS board PDF region, recoverable failed draft, library reuse, later edit, timestamped video and read-only controls');
} finally {
  await browser.close();
}
