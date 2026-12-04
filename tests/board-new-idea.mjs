import {expect} from '@playwright/test';

export async function boardNewIdeaJourney(browser,base) {
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await context.newPage();
  const canvas=page.getByTestId('board-canvas');
  const card=page.getByRole('form',{name:'新建研究卡片',exact:true});
  const editor=card.getByRole('textbox',{name:'卡片内容',exact:true});
  const save=card.getByRole('button',{name:'保存卡片',exact:true});
  const projectId='project-empty';
  const board=base+'/me/projects/'+projectId+'/archive?view=board&mode=overview';
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('literature-center:v1:data')));
  try {
    await page.goto(board);
    await expect(canvas).toBeVisible();
    const position={x:136,y:167};
    const world=await canvas.locator('.board-space').evaluate((element,p)=>{
      const transform=new DOMMatrix(getComputedStyle(element).transform);
      return {x:(p.x-transform.e)/transform.a,y:(p.y-transform.f)/transform.d};
    },position);
    await canvas.dblclick({position});
    await expect(editor).toBeFocused();
    await expect(card.getByRole('textbox')).toHaveCount(1);
    await expect(save).toBeDisabled();
    const title='广告右侧的留白有什么作用？';
    const body=title+'\n品牌文字压在右侧，试着与左侧的图案对照。';
    await editor.fill(body);
    await editor.press('Escape');
    await expect(card).toHaveCount(0);
    await page.goto(base+'/me/projects/project-demo-01/archive?view=board&mode=overview');
    await page.getByRole('button',{name:'写卡片',exact:true}).click();
    await expect(editor).toHaveValue('');
    await page.goto(board);
    await page.reload();
    await canvas.dblclick({position});
    await expect(editor).toHaveValue(body);
    // Simulate a full local store for one commit, then exercise the ordinary retry.
    await page.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(key==='literature-center:v1:data'){
          Storage.prototype.setItem=write;
          throw new DOMException('Storage quota','QuotaExceededError');
        }
        return write.call(this,key,value);
      };
    });
    await save.click();
    await expect(card.getByRole('alert')).toBeVisible();
    await expect(editor).toHaveValue(body);
    await editor.press('Control+Enter');
    await expect(card).toHaveCount(0);
    const saved=await state();
    const matches=saved.ideas.filter(i=>i.projectId===projectId&&i.title===title);
    expect(matches).toHaveLength(1);
    expect(matches[0].body).toBe(body);
    const nodes=saved.boardNodes.filter(n=>n.projectId===projectId&&n.ref.id===matches[0].id);
    expect(nodes).toHaveLength(1);
    expect(Math.abs(nodes[0].x-world.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(nodes[0].y-world.y)).toBeLessThanOrEqual(1);
    const created=page.getByTestId('board-node-'+nodes[0].id);
    await expect(created).toHaveAttribute('aria-pressed','true');
    await expect(created).toBeFocused();
    await page.getByRole('button',{name:'写卡片',exact:true}).click();
    await expect(editor).toHaveValue('');
    await editor.fill('准备丢弃的文字');
    await card.getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'写卡片',exact:true}).click();
    await expect(editor).toHaveValue('');
    expect((await state()).ideas.filter(i=>i.projectId===projectId)).toHaveLength(saved.ideas.filter(i=>i.projectId===projectId).length);
  } finally {await context.close();}
}
