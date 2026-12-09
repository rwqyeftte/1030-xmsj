import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
import {selectText} from './text-selection.mjs';

// Use a separate visitor so this walkthrough never changes personal research.
export async function workbenchJourney(browser,base,inspect) {
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const page=await context.newPage();
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const pid='project-demo-01';
  const title='外在主题与视觉元素';
  const question='广告图像和文案分别强调了什么？';
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('literature-center:v1:data')));
  const step=async(key)=>{if(inspect)await inspect(page,key);};
  const canvas=page.getByTestId('board-canvas');
  const library=page.getByRole('complementary',{name:'资料与摘录',exact:true});
  const search=library.getByRole('searchbox');
  const node=label=>page.getByRole('button',{name:'选择节点 '+label,exact:true});
  async function connect(from,to,type,reason) {
    const port=from.locator('.board-connect-port');
    await from.hover();
    await port.dragTo(to);
    const form=page.getByRole('form',{name:'建立研究关系'});
    const fromId=await from.getAttribute('data-node-id'),toId=await to.getAttribute('data-node-id');
    await expect.poll(async()=>(await state()).edgeBindings.some(edge=>edge.sourceNodeId===fromId&&edge.targetNodeId===toId&&edge.relationId===null)).toBe(true);
    await expect(form).toHaveCount(0);
    if(type==='compare')await step('04-connection');
    const fromTitle=await from.getByRole('heading').innerText();
    const toTitle=await to.getByRole('heading').innerText();
    await page.getByRole('button',{name:'普通连线：'+fromTitle+' — '+toTitle,exact:true}).press('Enter');
    await form.getByText('添加研究关系',{exact:true}).click();
    await form.getByLabel('关系类型').selectOption(type);
    await form.getByLabel('关系理由（必填）').fill(reason);
    await form.getByRole('button',{name:'确认建立关系'}).click();
    await expect(form).toHaveCount(0);
    const relation=type==='compare'?'比较':'背景';
    const savedEdge=(await state()).edgeBindings.find(edge=>edge.sourceNodeId===fromId&&edge.targetNodeId===toId&&edge.relationId);
    await page.locator('[data-edge-id="'+savedEdge.id+'"]').press('Enter');
    const detail=page.getByRole('dialog',{name:relation,exact:true});
    await expect(detail).toContainText(reason);
    await detail.getByRole('button',{name:'关闭对话框'}).click();
  }
  try {
    // Save an actual excerpt from an existing publication through the reader.
    await page.goto(base+'/resources/A02/read?view=text');
    const viewer=page.getByTestId('reader-content');
    const passage=viewer.locator('[data-text-paragraph="A02-p2-theme"]');
    const source=await passage.innerText();
    const start=source.indexOf('“外在主题”指的是');
    const index=await passage.evaluate(el=>Array.from(el.closest('article').querySelectorAll('[data-text-paragraph]')).indexOf(el));
    assert.ok(start>=0);
    const quote=await selectText(viewer,index,start,index,source.indexOf('。',start)+1);
    await viewer.getByRole('button',{name:'记笔记',exact:true}).click();
    await page.getByLabel('笔记标题',{exact:true}).fill(title);
    await page.getByLabel('我的观察与解释',{exact:true}).fill('对照广告画面时，先看图形和色彩，再读文字。');
    await page.getByRole('button',{name:'保存笔记',exact:true}).click();
    await expect.poll(async()=>(await state()).notes.some(note=>note.title===title)).toBe(true);

    await page.getByTestId('global-nav').getByRole('link',{name:'研究空间'}).click();
    await expect(page.getByRole('heading',{name:'研究空间',level:1})).toBeVisible();
    await page.getByRole('link',{name:'日用品广告研究',exact:true}).click();
    await expect(canvas).toBeVisible();
    await expect(page).toHaveURL(/project-demo-01\/archive/);
    await step('00-entry');
    if(!await library.isVisible())await page.getByRole('button',{name:'资料与摘录',exact:true}).click();
    await expect(library).toBeVisible();
    // Pan to an open area below the project's existing four seed cards.
    const frame=await canvas.boundingBox();
    const getTransform=()=>canvas.locator('.board-space').evaluate(el=>el.style.transform);
    const initialTransform=await getTransform();
    const x=frame.x+frame.width*.91;
    await page.mouse.move(x,frame.y+frame.height-12);
    await page.mouse.down({button:'middle'});
    await page.mouse.move(x,frame.y+12,{steps:8});
    await page.mouse.up({button:'middle'});
    await expect.poll(getTransform).not.toBe(initialTransform);

    await search.fill('金龙牌');
    const ad='金龙牌热水瓶广告';
    const adRow=library.locator('[draggable=true]').filter({hasText:ad});
    await expect(adRow).toBeVisible();
    await step('01-materials');
    await adRow.dragTo(canvas,{targetPosition:{x:48,y:45}});
    await expect(node(ad)).toBeVisible();

    await library.getByRole('button',{name:'摘录',exact:true}).click();
    await search.fill(title);
    const quoteRow=library.locator('[draggable=true]').filter({hasText:title});
    await quoteRow.dragTo(canvas,{targetPosition:{x:Math.round(frame.width*.69),y:45}});
    await expect(node(title)).toContainText(quote);
    await step('02-placed');
    await library.getByRole('button',{name:'资料',exact:true}).click();
    await search.fill('');

    const area=await canvas.boundingBox();
    await canvas.dblclick({position:{x:Math.round(frame.width*.34),y:Math.round(area.height*.61)}});
    const form=page.getByRole('form',{name:'新建研究卡片'});
    const content=form.getByRole('textbox',{name:'卡片内容',exact:true});
    await expect(form.getByRole('textbox')).toHaveCount(1);
    await expect(content).toBeFocused();
    await content.fill(question+'\n对照瓶身、品牌文字和版面层次，记录两者各自传达的信息。');
    await step('03-question');
    await form.getByRole('button',{name:'保存卡片'}).click();
    await expect(node(question)).toBeVisible();
    await connect(node(ad),node(question),'compare','对照瓶身插图和广告文案各自强调的信息。');
    await connect(node(question),node(title),'background','用论文中对外在主题的定义检查图形与色彩。');
    await step('05-connected');
    await node(question).getByRole('heading').dblclick();
    const inPlace=page.getByTestId('inplace-card');
    await expect(inPlace.getByRole('textbox',{name:'卡片正文'})).toBeFocused();
    await expect(node(ad)).toBeInViewport();await expect(node(title)).toBeInViewport();
    const revised=question+'\n左边画着热水瓶和龙，右边竖排品牌名。读者先看到哪一处？';
    await inPlace.getByRole('textbox',{name:'卡片正文'}).fill(revised);
    await step('08-research-in-place');
    await inPlace.getByRole('button',{name:'完成',exact:true}).click();
    await expect(node(question)).not.toContainText('读者先看到哪一处');
    await node(question).getByRole('heading').dblclick();
    await expect(inPlace.getByLabel('卡片正文')).toHaveValue(revised);
    await inPlace.getByRole('button',{name:'收起卡片',exact:true}).click();

    await node(title).getByRole('link',{name:/回到原文/}).click();
    await expect(viewer.locator('[data-text-paragraph="A02-p2-theme"] mark')).toHaveText(quote);
    await step('06-source');
    await page.getByRole('link',{name:'返回原工作版位置',exact:true}).click();
    await expect(node(title)).toHaveAttribute('aria-pressed','true');
    await expect(page.getByTestId('context-panel')).toHaveCount(0);
    await expect(inPlace).toHaveCount(0);
    // Keep the question selected and verify the actual saved transform after leaving.
    await node(question).getByRole('heading').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button',{name:'缩小画布',exact:true}).click();
    const transform=await getTransform();
    await page.getByTestId('global-nav').getByRole('link',{name:'首页',exact:true}).click();
    await page.getByTestId('global-nav').getByRole('link',{name:'研究空间',exact:true}).click();
    await expect(page.getByRole('heading',{name:'研究空间',level:1})).toBeVisible();
    await page.getByRole('link',{name:/^继续上次白板/}).click();
    await expect(node(question)).toHaveAttribute('aria-pressed','true');
    await expect.poll(getTransform).toBe(transform);
    await page.reload();
    await expect(node(question)).toHaveAttribute('aria-pressed','true');
    await expect.poll(getTransform).toBe(transform);
    const data=await state();
    const refs=data.boardNodes.filter(n=>n.projectId===pid).map(n=>n.ref);
    const saved=data.notes.find(n=>n.title===title);
    assert.equal(refs.filter(ref=>ref.id==='I05').length,1);
    assert.equal(refs.filter(ref=>ref.id===saved.id).length,1);
    const idea=data.ideas.find(i=>i.title===question);
    assert.ok(idea);
    assert.ok(data.relations.some(r=>r.from.id==='I05'&&r.to.id===idea.id&&r.type==='compare'));
    assert.ok(data.relations.some(r=>r.from.id===idea.id&&r.to.id===saved.id&&r.type==='background'));
    await step('07-resumed');
    assert.deepEqual(errors,[]);
  } finally {
    await context.close();
  }
}
