import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';

// Vite can serve a lazy whiteboard a different timestamped store URL from the
// one that mounted the application. Exercise that transition in a fresh tab.
const base=process.env.APP_BASE_URL||'http://127.0.0.1:5188';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();
  const alias='/src/store.tsx?t=1700000000000';
  let rewritten=false;
  let aliasRequested=false;
  page.on('request',request=>{
    if(request.url()===new URL(alias,base).href)aliasRequested=true;
  });
  await page.route('**/src/Board.tsx*',async route=>{
    const original=await route.fetch();
    const code=await original.text();
    const updated=code.replace(/from (["'])\/src\/store\.tsx(?:\?[^"']*)?\1/,(_,quote)=>'from '+quote+alias+quote);
    rewritten=updated!==code;
    await route.fulfill({response:original,body:updated});
  });
  await page.goto(base);
  await page.getByTestId('global-nav').getByRole('link',{name:'研究空间'}).click();
  await page.getByRole('link',{name:'日用品广告研究',exact:true}).click();
  await expect(page.getByTestId('board-canvas').or(page.getByRole('heading',{name:'页面未能加载'}))).toBeVisible();
  assert.ok(rewritten&&aliasRequested,'Expected distinct Vite store module URLs for the provider and lazy board');
  assert.equal(await page.getByText('AppProvider is required',{exact:true}).count(),0,'The lazy board lost its mounted provider');
  await expect(page.getByTestId('board-canvas')).toBeVisible();
  console.log('PASS lazy board reads the mounted provider across distinct store module URLs');
} finally {
  await browser.close();
}
