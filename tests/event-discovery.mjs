import {expect} from '@playwright/test';

const navNames=['首页','全站搜索','资源推荐','活动专题','研究空间'];
const linksToEvents='a[href*="/topics/"]';

export async function eventDiscoveryJourney(browser,base) {
  const context=await browser.newContext({viewport:{width:1280,height:860}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const main=page.getByRole('main');
  const nav=page.getByTestId('global-nav');
  const homeLink=nav.getByRole('link',{name:'首页',exact:true});
  const brand=page.getByRole('banner').getByRole('link',{name:'文献研究中心首页',exact:true});
  const current=nav.locator('a[aria-current="page"]');
  const eventLink=nav.getByRole('link',{name:'活动专题',exact:true});
  const group=page.getByRole('group',{name:'活动形式',exact:true});
  const sectionWith=name=>main.getByRole('region',{name,exact:true});
  const mark=page.getByRole('button',{name:'想参加',exact:true});
  const marked=page.getByRole('button',{name:'已标记想参加',exact:true});
  async function checkNavFits(){
    await expect(nav.getByRole('link')).toHaveText(navNames);
    for(const name of navNames){
      await expect(nav.getByRole('link',{name,exact:true})).toBeInViewport({ratio:1});
    }
    const navSizes=await nav.evaluate(el=>[el.clientWidth,el.scrollWidth]);
    expect(navSizes[1]).toBeLessThanOrEqual(navSizes[0]+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  }
  try {
    // Keep date-dependent preview and review scenarios stable as the sample calendar ages.
    await page.clock.setFixedTime('2026-12-04T02:00:00Z');
    await page.goto(base+'/');
    await checkNavFits();
    await expect(brand).toBeVisible();
    await expect(current).toHaveText(['首页']);
    for(const [name,pageId] of [['全站搜索','P02'],['资源推荐','P04'],['活动专题','P05'],['研究空间','P13']]){
      const link=nav.getByRole('link',{name,exact:true});
      await link.click();
      await expect(main).toHaveAttribute('data-page-id',pageId);
      await expect(current).toHaveText([name]);
    }
    await brand.click();
    await expect(current).toHaveText(['首页']);
    await expect(main.getByRole('heading',{name:'活动专题',exact:true})).toBeVisible();
    const featured=main.locator(linksToEvents).first();
    await expect(featured).toBeVisible();
    await featured.click();
    await expect(main).toHaveAttribute('data-page-id','P06');
    await expect(current).toHaveText(['活动专题']);
    await homeLink.click();
    await expect(main).toHaveAttribute('data-page-id','P01');
    await expect(current).toHaveText(['首页']);
    await main.getByRole('link',{name:'全部活动',exact:true}).click();
    await expect(eventLink).toHaveAttribute('aria-current','page');
    await expect(main.getByRole('heading',{name:'活动专题',level:1})).toBeVisible();

    // Each filter retains the selected format across the activity and return navigation.
    const filters=[
      {format:'线上',excluded:['sign-walk']},
      {format:'线下',excluded:['everyday-show-and-tell']},
    ];
    for(const {format,excluded} of filters){
      await group.getByRole('button',{name:format,exact:true}).click();
      await expect(group.getByRole('button',{name:format,exact:true})).toHaveAttribute('aria-pressed','true');
      for(const id of excluded)await expect(main.locator('a[href*="/topics/'+id+'"]')).toHaveCount(0);
      for(const tags of await main.locator('.event-entry .event-format').allTextContents())expect(tags).toBe(format);
      const link=sectionWith('活动预告').locator(linksToEvents).first();
      await expect(link).toBeVisible();
      await link.click();
      await expect(main).toHaveAttribute('data-page-id','P06');
      await expect(main).toContainText(format);
      await expect(main.getByRole('heading',{name:'活动安排',exact:true})).toBeVisible();
      await expect(main.getByRole('heading',{name:'参与方式',exact:true})).toBeVisible();
      await expect(main.getByText(format==='线上'?'线上形式':'活动地点',{exact:true})).toBeVisible();
      await expect(mark).toBeVisible();
      await mark.click();
      await expect(marked).toHaveAttribute('aria-pressed','true');
      const detail=page.url();
      await page.reload();
      await expect(marked).toHaveAttribute('aria-pressed','true');
      const title=await main.getByRole('heading',{level:1}).innerText();
      const selectedEvent=page.getByRole('link',{name:title,exact:true});
      const result=sectionWith('活动预告').getByRole('article').filter({has:selectedEvent});
      const interest=result.getByText('已标记想参加',{exact:true});
      await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      await expect(group.getByRole('button',{name:format,exact:true})).toHaveAttribute('aria-pressed','true');
      await expect(interest).toBeVisible();
      await result.getByRole('link',{name:title,exact:true}).click();
      await expect(page).toHaveURL(detail);
      await marked.click();
      await expect(mark).toHaveAttribute('aria-pressed','false');
      await page.reload();
      await expect(mark).toHaveAttribute('aria-pressed','false');
      await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      await expect(main).toHaveAttribute('data-page-id','P05');
      await expect(group.getByRole('button',{name:format,exact:true})).toHaveAttribute('aria-pressed','true');
      await expect(result).toBeVisible();
      await expect(interest).toHaveCount(0);
    }
    await group.getByRole('button',{name:'全部',exact:true}).click();
    const pastEntries=sectionWith('往期回顾').getByRole('heading',{level:3}).getByRole('link');
    const pastCount=await pastEntries.count();
    expect(pastCount).toBeGreaterThan(0);
    for(let index=0;index<pastCount;index++){
      await pastEntries.nth(index).click();
      await expect(main.getByRole('heading',{name:'活动回顾',exact:true})).toBeVisible();
      await expect(mark).toHaveCount(0);
      await expect(marked).toHaveCount(0);
      const story=main.getByRole('region',{name:'活动回顾',exact:true});
      if(await story.count()){
        await expect(story.getByRole('link',{name:'阅读微信原文',exact:true})).toHaveAttribute('href',/^https:\/\//);
        await expect(story.getByRole('paragraph').first()).toBeVisible();
        const photos=story.getByRole('img');
        expect(await photos.count()).toBeGreaterThan(0);
        for(const photo of await photos.all()){
          await photo.scrollIntoViewIfNeeded();
          await expect(photo).toHaveAttribute('alt',/\S/);
          await expect.poll(()=>photo.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
        }
      }
      await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
    }

    // The former topic links remain valid entry points without reopening the literature chat.
    await page.goto(base+'/topics/topic-demo-01?chat=1');
    await expect(main).toHaveAttribute('data-page-id','P06');
    await expect(main.getByRole('heading',{name:'街区招牌摄影漫步',level:1})).toBeVisible();
    await expect(main.getByRole('link',{name:'返回活动专题',exact:true})).toBeVisible();
    await expect(page.getByTestId('research-chat')).toHaveCount(0);
    await expect(main.locator('a[href*="/search/results"]')).toHaveCount(0);

    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      await eventLink.click();
      await checkNavFits();
      await expect(current).toHaveText(['活动专题']);
      for(const id of ['factory-craft-writing-camp','design-history-writing-workshop']){
        const card=sectionWith('往期回顾').getByRole('article').filter({has:page.locator('a[href*="/topics/'+id+'"]')});
        await expect(card.getByRole('img')).toBeVisible();
        await card.getByRole('link').click();
        const story=main.getByRole('region',{name:'活动回顾',exact:true});
        await expect(story.getByRole('paragraph').first()).toBeVisible();
        const image=story.getByRole('img').first();
        await image.scrollIntoViewIfNeeded();
        await expect.poll(()=>image.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
        const bounds=await image.boundingBox();
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x+bounds.width).toBeLessThanOrEqual(width+1);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      }
      await homeLink.click();
      await expect(main).toHaveAttribute('data-page-id','P01');
      await expect(current).toHaveText(['首页']);
      await checkNavFits();
    }
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
}
