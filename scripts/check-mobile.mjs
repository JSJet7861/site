import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const output='D:/GN/mobile-review';await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 for(const width of [320,360,390,430,768]){
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ru-RU'});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{
   const path=new URL(route.request().url()).pathname;
   const body=path==='/api/config'?{enabled:true,reportsEnabled:true}:path==='/api/start'?{dueAt:new Date(Date.now()+600000).toISOString()}:path==='/api/finish'?{score:3,includedInReport:true}:{};
   return route.fulfill({json:body});
  });
  async function check(screen){
   await page.evaluate(()=>document.fonts.ready);
   const layout=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(el).position!=='absolute').slice(0,5).map(el=>el.tagName+'.'+el.className)}));
   assert.ok(layout.document<=width+1,`${width} ${screen}: ${JSON.stringify(layout)}`);
   assert.deepEqual(errors,[],`${width} ${screen} script errors`);
   if([320,390,768].includes(width))await page.screenshot({path:`${output}/${width}-${screen}.png`,fullPage:true});
  }
  await page.goto('http://127.0.0.1:4173',{waitUntil:'networkidle'});await check('home');
  await page.getByPlaceholder('Имя и фамилия').fill('Проверка экрана');
  await page.getByPlaceholder('6 А',{exact:true}).fill('6 А');
  await page.getByRole('button',{name:'Начать путешествие'}).click();
  for(let i=0;i<5;i++){
   await page.locator('.question').waitFor();
   const image=page.locator('.question-photo img');await image.waitFor({state:'visible'});
   assert.ok(await image.evaluate(el=>el.complete&&el.naturalWidth>0),'Question photo must load');
   if(i===0||i===4)await check('question-'+(i+1));else await check('question-'+(i+1));
   await page.locator('input[type=radio]').first().check();
   await page.getByRole('button',{name:i===4?'Завершить тест':'Продолжить',exact:true}).click();
  }
  await page.locator('.results').waitFor();await check('results');
  await page.getByRole('button',{name:'Места маршрута',exact:true}).click();await page.locator('.gallery').waitFor();await check('gallery');
  console.log(`${width}px: home, five questions, photos, results and gallery passed.`);
  await context.close();
 }
}finally{await browser.close();}
