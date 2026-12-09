import {expect} from '@playwright/test';

export async function savedMaterialsJourney(browser,base) {
  const context=await browser.newContext({viewport:{width:1280,height:860}});
  const page=await context.newPage();
  const globalNav=page.getByTestId('global-nav');
  const views=page.getByRole('navigation',{name:'研究空间视图',exact:true});
  const libraryLink=views.getByRole('link',{name:'我的资料',exact:true});
  const boardsLink=views.getByRole('link',{name:'我的白板',exact:true});
  const heading=page.getByRole('heading',{name:'研究空间',level:1});
  const workbench=globalNav.getByRole('link',{name:'研究空间',exact:true});
  const folderName='广告图像与日用器物';
  const card=id=>page.getByTestId('resource-card-'+id);
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('literature-center:v1:data')));
  const currentFolder=data=>data.collections.find(c=>c.ownerId===data.session.userId&&c.title===folderName);
  const folderLink=page.getByRole('link',{name:new RegExp('^'+folderName)});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));

  async function collect(create=false) {
    await page.getByRole('button',{name:'加入收藏夹',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'加入收藏夹',exact:true});
    if(create)await dialog.getByLabel('或新建收藏夹').fill(folderName);
    else await dialog.getByLabel('选择收藏夹').selectOption({label:folderName});
    await dialog.getByRole('button',{name:'确认加入',exact:true}).click();
    await expect(dialog).toHaveCount(0);
  }

  try {
    await page.goto(base+'/');
    await expect(workbench).toBeVisible();
    await expect(globalNav.getByRole('link',{name:'我的资料',exact:true})).toHaveCount(0);
    const featured=page.locator('.discovery-card-grid [data-resource-id]');
    await expect(featured.nth(1)).toBeVisible();
    const [paper,second]=await featured.evaluateAll(rows=>rows.slice(0,2).map(row=>row.dataset.resourceId));
    await card(paper).getByRole('heading').getByRole('link').click();
    const save=page.getByTestId('save-resource-'+paper);
    await save.click();
    await expect(save).toHaveText('已保存到我的资料');
    const before=await state();
    await collect(true);
    const revision=currentFolder(await state()).revision;
    await collect();
    expect(currentFolder(await state()).revision).toBe(revision);

    // A second resource is in the folder alone, without a separate personal save.
    await page.getByRole('banner').getByRole('link',{name:'文献研究中心首页',exact:true}).click();
    await card(second).getByRole('heading').getByRole('link').click();
    const title=await page.getByRole('heading',{level:1}).innerText();
    await collect();
    await page.reload();
    await workbench.click();
    await expect(heading).toBeVisible();
    await expect(boardsLink).toHaveAttribute('aria-current','page');
    await expect(page.getByTestId('board-canvas')).toHaveCount(0);
    await libraryLink.click();
    await expect(heading).toBeVisible();
    await expect(page.getByRole('heading',{name:'全部资料',level:2})).toBeVisible();
    await expect(libraryLink).toHaveAttribute('aria-current','page');
    await expect(workbench).toHaveAttribute('aria-current','page');
    await expect(globalNav.getByRole('link',{name:'我的资料',exact:true})).toHaveCount(0);
    for(const id of [paper,second])await expect(card(id)).toBeVisible();
    await expect(card(paper).getByTestId('save-resource-'+paper)).toHaveText('已保存');
    await expect(card(second).getByTestId('save-resource-'+second)).toHaveText('保存资料');
    await folderLink.click();
    const folderUrl=page.url();
    await expect(page).toHaveURL(/\/me\/library\?collectionId=/);
    await page.reload();
    await expect(heading).toBeVisible();
    await expect(page.getByRole('heading',{name:folderName,level:2})).toBeVisible();
    await expect(page.locator('.library-entry')).toHaveCount(2);
    for(const id of [paper,second])await expect(card(id)).toBeVisible();

    await boardsLink.click();
    await expect(boardsLink).toHaveAttribute('aria-current','page');
    await expect(page.getByRole('heading',{name:folderName,level:2})).toHaveCount(0);
    await libraryLink.click();
    await expect(page).toHaveURL(folderUrl);
    await expect(page.getByRole('heading',{name:folderName,level:2})).toBeVisible();
    await boardsLink.click();
    await page.goBack();
    await expect(page).toHaveURL(folderUrl);
    await expect(page.getByRole('heading',{name:folderName,level:2})).toBeVisible();
    await page.goForward();
    await expect(boardsLink).toHaveAttribute('aria-current','page');
    await expect(page.getByTestId('board-canvas')).toHaveCount(0);
    await page.getByRole('link',{name:'日用品广告研究',exact:true}).click();
    await page.getByRole('button',{name:'资料与摘录',exact:true}).click();
    const shelf=page.getByRole('complementary',{name:'资料与摘录',exact:true});
    await shelf.getByRole('searchbox').fill(title);
    await expect(shelf.getByRole('heading',{name:'其他已存资料'})).toBeVisible();
    await expect(shelf.getByRole('button',{name:'放到画布',exact:true})).toBeVisible();
    await shelf.getByRole('link',{name:'我的资料与收藏夹',exact:true}).click();
    await expect(heading).toBeVisible();
    await expect(libraryLink).toHaveAttribute('aria-current','page');
    await expect(page.getByRole('heading',{name:'全部资料',level:2})).toBeVisible();
    await folderLink.click();
    await page.getByRole('button',{name:'切换图文'}).click();
    const cover=card(paper).locator('.local-resource-cover img');
    await cover.scrollIntoViewIfNeeded();
    await expect(cover).toBeVisible();
    await expect.poll(()=>cover.evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
    await card(paper).getByRole('checkbox').check();
    await expect(page.getByText('已选 1 项',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'取消选择'}).click();
    await expect(card(paper).getByRole('checkbox')).not.toBeChecked();

    await page.setViewportSize({width:390,height:844});
    const filters=page.getByRole('button',{name:/来源与收藏夹/});
    await expect(filters).toHaveAttribute('aria-expanded','false');
    await expect(folderLink).toBeHidden();
    await filters.click();
    await expect(folderLink).toBeVisible();
    await page.getByRole('button',{name:'中心资料',exact:true}).click();
    await expect(filters).toHaveAttribute('aria-expanded','false');
    await expect(card(paper)).toBeVisible();
    const after=await state();
    for(const id of [paper,second]) {
      expect(currentFolder(after).members.filter(m=>m.kind==='resource'&&m.id===id)).toHaveLength(1);
    }
    expect(after.personalSaves.filter(s=>s.userId===after.session.userId&&s.resourceId===paper)).toHaveLength(1);
    expect(after.personalSaves.some(s=>s.userId===after.session.userId&&s.resourceId===second)).toBe(false);
    expect(after.boardNodes).toEqual(before.boardNodes);
    expect(after.projectMembers).toEqual(before.projectMembers);
    expect(errors).toEqual([]);
  } finally {await context.close();}
}
