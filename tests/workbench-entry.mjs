import {expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

export async function workbenchEntryJourney(browser,base) {
  const context=await browser.newContext({viewport:{width:1280,height:860}});
  const page=await context.newPage();
  const globalNav=page.getByTestId('global-nav');
  const workbench=globalNav.getByRole('link',{name:'研究空间',exact:true});
  const directory=page.getByRole('heading',{name:'研究空间',level:1});
  const views=page.getByRole('navigation',{name:'研究空间视图'});
  const canvas=page.getByTestId('board-canvas');
  const continueBoard=page.getByRole('link',{name:/^继续上次白板/});
  const search=page.getByRole('searchbox',{name:'搜索白板'});
  const rootName='日用品广告研究',childName='品牌文字与版面';
  const childNode=page.getByTestId('board-node-reused-photo');
  const transform=()=>canvas.locator('.board-space').evaluate(el=>el.style.transform);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    // Represent an existing project with a nested board and a reused photo.
    const seed=JSON.parse(await readFile(new URL('../contracts/fixtures.json',import.meta.url),'utf8'));
    const projectId='project-demo-01',groupId='evidence-group',boardId='ad-lettering';
    seed.whiteboards=[
      {projectId,id:groupId,title:'广告证据'},
      {projectId,id:boardId,parentId:groupId,title:childName}
    ];
    seed.boardNodes.push({...seed.boardNodes.find(node=>node.id==='node-2'),id:'reused-photo',boardId,x:64,y:96});
    await context.addInitScript(data=>{
      const key='literature-center:v1:data';
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data));
    },seed);
    await page.goto(base+'/');
    await expect(page.getByRole('link',{name:/^继续研究/})).toHaveCount(0);
    await page.getByRole('link',{name:'进入研究空间',exact:true}).click();
    await expect(directory).toBeVisible();
    await page.goBack();
    await workbench.click();
    await expect(directory).toBeVisible();
    await expect(page).toHaveURL(/\/me\/projects$/);
    await expect(workbench).toHaveAttribute('aria-current','page');
    await expect(views.getByRole('link',{name:'我的白板'})).toHaveAttribute('aria-current','page');
    await expect(continueBoard).toHaveCount(0);
    await expect(canvas).toHaveCount(0);
    await page.goBack();
    await expect(directory).toHaveCount(0);
    await expect(page.getByTestId('search-input')).toBeVisible();
    await page.goForward();
    await expect(directory).toBeVisible();

    await search.fill(childName);
    const child=page.getByRole('link',{name:'广告证据 / '+childName,exact:true});
    await expect(child).toBeVisible();
    const filteredDirectory=page.url();
    await views.getByRole('link',{name:'我的资料',exact:true}).click();
    await expect(page.getByRole('heading',{name:'全部资料',level:2})).toBeVisible();
    await views.getByRole('link',{name:'我的白板',exact:true}).click();
    await expect(page).toHaveURL(filteredDirectory);
    await expect(search).toHaveValue(childName);
    await child.click();
    await expect(page.getByRole('heading',{name:childName,level:1})).toBeVisible();
    await childNode.getByRole('heading').click();
    await page.getByRole('button',{name:'放大画布',exact:true}).click();
    const savedTransform=await transform();

    await page.goBack();
    await expect(directory).toBeVisible();
    await expect(page).toHaveURL(filteredDirectory);
    await expect(search).toHaveValue(childName);
    await expect(child).toBeVisible();
    await page.goForward();
    await expect(childNode).toHaveAttribute('aria-pressed','true');
    await expect.poll(transform).toBe(savedTransform);

    await workbench.click();
    await expect(directory).toBeVisible();
    await expect(search).toHaveValue(childName);
    await search.fill('');
    await expect(continueBoard).toHaveAccessibleName(new RegExp(childName));
    await page.reload();
    await expect(directory).toBeVisible();
    await continueBoard.click();
    await expect(childNode).toHaveAttribute('aria-pressed','true');
    await expect.poll(transform).toBe(savedTransform);
    await page.getByRole('link',{name:'上一级白板：广告证据',exact:true}).click();
    await expect(page.getByRole('heading',{name:'广告证据',level:1})).toBeVisible();
    await page.getByRole('link',{name:'进入子白板 '+childName,exact:true}).click();
    await expect(childNode).toHaveAttribute('aria-pressed','true');
    await globalNav.getByRole('link',{name:'首页',exact:true}).click();
    const resumeRow=page.locator('.home-resume');
    await expect(resumeRow.getByRole('link')).toHaveCount(1);
    await resumeRow.getByRole('link',{name:childName,exact:true}).click();
    await expect(page.getByRole('heading',{name:childName,level:1})).toBeVisible();
    await page.getByTestId('global-nav').getByRole('link',{name:'首页',exact:true}).click();
    await workbench.click();
    await expect(directory).toBeVisible();
    await page.getByRole('link',{name:rootName,exact:true}).click();
    await expect(page.getByRole('heading',{name:rootName,level:1})).toBeVisible();
    await expect(page.getByTestId('board-node-node-2')).toBeVisible();
    await expect(childNode).toHaveCount(0);

    await page.goto(base+'/me/projects?view=all');
    await expect(directory).toBeVisible();
    await page.getByRole('button',{name:'已归档',exact:true}).click();
    const archive=page.getByRole('link',{name:'已归档课题（只读演示）',exact:true});
    await archive.click();
    await expect(canvas).toBeVisible();
    await expect(page.getByRole('button',{name:'写卡片',exact:true})).toHaveCount(0);
    await page.goBack();
    await expect(archive).toBeVisible();
    await page.getByRole('button',{name:'进行中',exact:true}).click();
    await expect(continueBoard).toHaveAccessibleName(new RegExp(rootName));
    expect(errors).toEqual([]);
  } finally {await context.close();}
}
