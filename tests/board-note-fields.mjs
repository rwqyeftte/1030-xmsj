import {pathToFileURL} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {selectText} from './text-selection.mjs';

export async function boardNoteFieldsJourney(browser,base,capture) {
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});
  try {
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/');
    await page.getByTestId('global-nav').getByRole('link',{name:'工作台',exact:true}).click();
    await page.getByRole('link',{name:'日用品广告研究',exact:true}).click();
    await expect(page.getByTestId('board-canvas')).toBeVisible();
    const board=page.url().split('?')[0]+'?view=board';
    const article=page.getByRole('button',{name:'选择节点 保温瓶研究准备',exact:true});
    const dialog=page.getByTestId('context-panel');
    const reader=dialog.getByTestId('reader-content');
    const titleField=dialog.getByRole('textbox',{name:/^卡片标题(?:（可选）)?$/});
    const observation=dialog.getByRole('textbox',{name:'笔记正文',exact:true});
    const putOnBoard=dialog.getByRole('button',{name:'放到白板',exact:true});
    const inline=page.getByTestId('inplace-card');
    const body=inline.getByRole('textbox',{name:'卡片正文',exact:true});
    const done=inline.getByRole('button',{name:'完成',exact:true});
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('literature-center:v1:data')));
    await page.getByRole('button',{name:'适应画布',exact:true}).click();
    await article.getByRole('heading').dblclick();
    await expect(reader).toHaveAttribute('data-content-kind','text');
    await expect(observation).toHaveCount(0);
    const textTitle='先看保温瓶怎样被使用';
    const textBody='下次看广告时，先记下握持和开盖的动作。';
    const paragraphText='阅读练习从一只日常使用的保温瓶开始。';
    const paragraph=reader.locator('[data-text-paragraph="para-4"]');
    await paragraph.scrollIntoViewIfNeeded();
    const target=await paragraph.evaluate((el,quote)=>{
      const text=document.createTreeWalker(el,NodeFilter.SHOW_TEXT).nextNode();
      const range=document.createRange();
      range.setStart(text,0);range.setEnd(text,quote.length);
      const rects=Array.from(range.getClientRects());
      const first=rects[0],last=rects.at(-1);
      return {start:{x:first.left+1,y:first.top+first.height/2},end:{x:last.right-1,y:last.top+last.height/2}};
    },paragraphText);
    await page.mouse.move(target.start.x,target.start.y);
    await page.mouse.down();
    await page.mouse.move(target.end.x,target.end.y,{steps:12});
    await page.mouse.up();
    await expect.poll(()=>page.evaluate(()=>getSelection()?.toString())).toBe(paragraphText);
    await dialog.getByRole('button',{name:'摘录选段',exact:true}).click();
    await expect(dialog.getByRole('blockquote')).toHaveText(paragraphText);
    await titleField.fill(textTitle);
    await observation.fill(textBody);
    await page.reload();
    await expect(titleField).toHaveValue(textTitle);
    await expect(observation).toHaveValue(textBody);
    if(capture)await capture(dialog.locator('.board-reading-clip'),'composer');
    await putOnBoard.click();
    const textCard=page.getByRole('button',{name:'选择节点 '+textTitle,exact:true});
    await expect(textCard).toHaveAttribute('aria-pressed','true');
    await expect(textCard.getByRole('heading')).toHaveText(textTitle);
    await expect(textCard.getByText(textBody,{exact:true})).toBeVisible();
    const textState=await state();
    const textNote=textState.notes.find(n=>n.title===textTitle);
    const textAnchor=textState.anchors.find(a=>a.id===textNote.revisions.at(-1).anchorIds[0]);
    expect(textAnchor.kind).toBe('text');
    expect(textAnchor.quote).toBe(paragraphText);
    expect(textAnchor.paragraphId).toBe('para-4');
    expect(textAnchor.startOffset).toBe(0);expect(textAnchor.endOffset).toBe(paragraphText.length);
    expect(textAnchor.resourceId).toBe('DEMO-TEXT');
    await textCard.getByRole('heading').dblclick();
    await expect(body).toHaveValue(textBody);
    await expect(inline.getByRole('blockquote')).toHaveText(paragraphText);
    const revisedBody='下次看广告时，先记下握持和开盖的动作，再对照画面怎样表现“好用”。';
    await body.fill(revisedBody);
    await done.click();
    await expect(inline).toHaveCount(0);
    await expect(textCard.getByRole('heading')).toHaveText(textTitle);
    await expect(textCard.getByText(revisedBody,{exact:true})).toBeVisible();
    await page.reload();
    await expect(textCard.getByRole('heading')).toHaveText(textTitle);
    await expect(textCard.getByText(revisedBody,{exact:true})).toBeVisible();
    if(capture)await capture(textCard,'saved-card');
    await textCard.getByRole('heading').dblclick();
    await expect(body).toHaveValue(revisedBody);
    await inline.getByRole('link',{name:/回到原文/}).click();
    await expect(page.getByTestId('reader-content').locator('[data-text-paragraph="para-4"] mark')).toHaveText(paragraphText);

    for(const [start,bodyWithoutTitle] of [[1,''],[17,'从笔记再次核对资料出处。']]){
      await page.goto(board+'&mode=deep&focusNodeId=node-1');
      const excerpt=await selectText(reader,0,start,0,start+14);
      await dialog.getByRole('button',{name:'摘录选段',exact:true}).click();
      await expect(titleField).toHaveValue('');
      await expect(observation).toHaveValue('');
      if(bodyWithoutTitle)await observation.fill(bodyWithoutTitle);
      await putOnBoard.click();
      const card=page.getByRole('button',{name:'选择节点 '+excerpt,exact:true});
      await expect(card.getByRole('heading')).toHaveText(excerpt);
      if(bodyWithoutTitle)await expect(card.getByText(bodyWithoutTitle,{exact:true})).toBeVisible();
      await card.getByRole('heading').dblclick();
      await expect(body).toHaveValue(bodyWithoutTitle);
      await expect(inline.getByRole('link',{name:/回到原文/})).toBeVisible();
    }

    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    await boardNoteFieldsJourney(browser,process.env.APP_BASE_URL||'http://127.0.0.1:5188');
    console.log('PASS 白板文字摘录、标题、笔记正文、编辑、刷新和原文定位');
  } finally {
    await browser.close();
  }
}
