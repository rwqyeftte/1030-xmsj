import {expect} from '@playwright/test';

const navNames=['首页','全站搜索','资源推荐','活动专题','研究空间'];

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
  const mark=main.getByRole('button',{name:'想参加',exact:true});
  const marked=main.getByRole('button',{name:'已标记想参加',exact:true});
  async function checkRecruitment({format,title,limit,status,email,opens,closes}){
    await expect(main).toHaveAttribute('data-page-id','P06');
    await expect(main.getByRole('heading',{name:title,level:1})).toBeVisible();
    await expect(main.getByRole('heading',{name:'活动安排',exact:true})).toBeVisible();
    await expect(main.getByRole('heading',{name:'参与方式',exact:true})).toBeVisible();
    await expect(main.getByText(format==='线上'?'线上形式':'活动地点',{exact:true})).toBeVisible();
    await expect(main).not.toContainText(/筹备中|示例|演示/);
    const signup=sectionWith('报名信息');
    for(const text of [limit,status,'免费','报名开始',opens,'报名截止',closes,'北京时间','仅在本机记录参与意向']){
      await expect(signup).toContainText(text);
    }
    await expect(sectionWith('活动咨询')).toContainText(email);
    await expect(main.locator('a[href^="mailto:"], a[href^="tel:"], .event-registration a')).toHaveCount(0);
    await expect(main.getByRole('link',{name:'前往报名'})).toHaveCount(0);
    await expect(mark).toBeVisible();
  }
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
    // One registration window is open, the other has yet to begin.
    await page.clock.setFixedTime('2026-12-23T02:00:00Z');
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
    const featured=main.locator('.home-event[href*="/topics/sign-walk"]');
    await expect(featured.locator('.event-signup-summary')).toContainText('限 20 人');
    await expect(featured.locator('.event-signup-summary')).toContainText('报名中');
    await expect(featured).not.toContainText(/示例|演示/);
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
      {
        format:'线上',id:'everyday-show-and-tell',title:'打开一件日用品：线上分享会',excluded:'sign-walk',
        limit:'限 60 人',status:'报名未开始',email:'sharing@example.org',
        opens:'2026年12月28日 10:00',closes:'2027年1月15日 12:00',
      },
      {
        format:'线下',id:'sign-walk',title:'街区招牌摄影漫步',excluded:'everyday-show-and-tell',
        limit:'限 20 人',status:'报名中',email:'walk@example.org',
        opens:'2026年12月20日 10:00',closes:'2027年1月6日 18:00',
      },
    ];
    for(const activity of filters){
      const {format,id,title,excluded,limit,status,opens,closes}=activity;
      const filter=group.getByRole('button',{name:format,exact:true});
      await filter.click();
      await expect(filter).toHaveAttribute('aria-pressed','true');
      await expect(main.locator('a[href*="/topics/'+excluded+'"]')).toHaveCount(0);
      for(const tags of await main.locator('.event-entry .event-format').allTextContents())expect(tags).toBe(format);
      const card=sectionWith('活动预告').getByRole('article').filter({has:page.locator('a[href*="/topics/'+id+'"]')});
      const summary=card.locator('.event-signup-summary');
      const next=status==='报名中'?closes+' 截止':opens+' 开放';
      for(const text of [limit,status,next])await expect(summary).toContainText(text);
      await expect(card).not.toContainText(/筹备中|示例|演示/);
      const link=card.getByRole('link',{name:title,exact:true});
      await link.click();
      await checkRecruitment(activity);
      if(id==='sign-walk')await expect(main.getByRole('img')).toBeVisible();
      const detail=page.url();
      await mark.click();
      await expect(marked).toHaveAttribute('aria-pressed','true');
      await page.reload();
      await expect(marked).toHaveAttribute('aria-pressed','true');
      await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      await expect(filter).toHaveAttribute('aria-pressed','true');
      const interest=card.getByText('已标记想参加',{exact:true});
      await expect(interest).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(detail);
      await marked.click();
      await expect(mark).toHaveAttribute('aria-pressed','false');
      await page.reload();
      await expect(mark).toHaveAttribute('aria-pressed','false');
      await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      await expect(main).toHaveAttribute('data-page-id','P05');
      await expect(filter).toHaveAttribute('aria-pressed','true');
      await expect(link).toBeVisible();
      await expect(interest).toHaveCount(0);
    }
    await group.getByRole('button',{name:'全部',exact:true}).click();
    const pastEntries=sectionWith('往期回顾').getByRole('heading',{level:3}).getByRole('link');
    const pastCount=await pastEntries.count();
    expect(pastCount).toBeGreaterThan(0);
    for(let index=0;index<pastCount;index++){
      await pastEntries.nth(index).click();
      await expect(main.getByRole('heading',{name:'活动回顾',exact:true})).toBeVisible();
      await expect(sectionWith('报名信息')).toHaveCount(0);
      await expect(sectionWith('活动咨询')).toHaveCount(0);
      await expect(main.getByRole('button',{name:/想参加/})).toHaveCount(0);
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
    await checkRecruitment(filters.find(activity=>activity.id==='sign-walk'));
    await expect(main.getByRole('link',{name:'返回活动专题',exact:true})).toBeVisible();
    await expect(page.getByTestId('research-chat')).toHaveCount(0);
    await expect(main.locator('a[href*="/search/results"]')).toHaveCount(0);

    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      await eventLink.click();
      await checkNavFits();
      await expect(current).toHaveText(['活动专题']);
      for(const activity of filters){
        const link=sectionWith('活动预告').getByRole('link',{name:activity.title,exact:true});
        await link.click();
        await checkRecruitment(activity);
        await checkNavFits();
        await page.getByRole('link',{name:'返回活动专题',exact:true}).click();
      }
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
