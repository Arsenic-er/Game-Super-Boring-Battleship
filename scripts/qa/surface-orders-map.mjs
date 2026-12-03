// Browser-only check using an isolated profile and a loopback Vite instance.
// qa's locked Playwright dependencies and Chromium are required; set BROWSER_EXECUTABLE if needed.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".qa/browsers");
process.env.LD_LIBRARY_PATH = [resolve(".qa/sysroot/usr/lib/x86_64-linux-gnu"),resolve(".qa/sysroot/lib/x86_64-linux-gnu"),process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
const {chromium} = await import("../../.qa/node_modules/playwright/index.mjs");
const dir=resolve(".qa/surface-map-browser");
await mkdir(dir,{recursive:true});
const bridge=`
import { createDeveloperShipState as qaShip } from "/src/sim/simulation.ts";
{
 const calls=[];
 const real=session.setSurfaceOrder.bind(session);
 session.setSurfaceOrder=(...args)=>{const ok=real(...args);calls.push([...args,ok]);return ok;};
 window.__surfaceTest={
   start(){
     view.engine.stopRenderLoop();
     const next=createInitialState(464852,"battle");
     next.mapId="open-sea-range";next.airSupport="none";next.airSquadrons=[];
     const spawn=(id,cl,x,z)=>qaShip({id,shipClassId:cl,team:"player",aiControlled:id!=="player",position:{x,y:0,z},heading:0});
     next.ships=[spawn("player","richelieu",0,-1600),spawn("escort","edinburgh",-1800,900),spawn("leader","richelieu",1750,700)];
     const enemy=spawn("enemy","edinburgh",4500,4700);enemy.team="enemy";next.ships.push(enemy);
     session.reset(next);enterActiveBattle(next,"surface-qa");tacticalMap.update(next);
   },
   locale(id){tacticalMap.setLocale(id);},
   point(id){const m=tacticalMap.surface.roster.find(m=>m.ship.id===id);
     if(!m) throw Error("Marker missing: "+id);const r=tacticalMap.largeMap.getBoundingClientRect();return {x:r.x+m.point.x,y:r.y+m.point.y};},
   tick(){for(let i=0;i<18;i++)session.step(new Map(),1/60);tacticalMap.update(state);},
   snapshot(){const s=state.ships.find(s=>s.id==="escort");return {status:state.status,order:s.surfaceOrder??null,phase:s.aiDecision?.surfaceOrder?.phase??null,expanded:tacticalMap.isExpanded(),calls:[...calls]};}
 };
}
`;
let server,browser,ctx;
const report={checks:[],errors:[]};
try{
  server=await createServer({cacheDir:dir+"/vite",clearScreen:false,server:{host:"127.0.0.1",port:0,hmr:false,watch:{ignored:["**/*"]}}});
  await server.listen();
  const {port}=server.httpServer.address();
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE || undefined,headless:true,args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  for(const touch of [false,true]){
    ctx=await browser.newContext({viewport:touch?{width:915,height:412}:{width:1366,height:768},hasTouch:touch,deviceScaleFactor:1});
    const page=await ctx.newPage();
    page.on("pageerror",e=>report.errors.push(e.message));
    await page.route("**/src/main.ts",async route=>{const res=await route.fetch();await route.fulfill({response:res,body:await res.text()+"\n"+bridge});});
    await page.goto("http://127.0.0.1:"+port,{waitUntil:"domcontentloaded",timeout:120000});
    await page.waitForFunction(()=>window.__surfaceTest,{},{timeout:90000});
    await page.evaluate(()=>window.__surfaceTest.start());
    const snap=()=>page.evaluate(()=>window.__surfaceTest.snapshot());
    const tick=()=>page.evaluate(()=>window.__surfaceTest.tick());
    const clickShip=async id=>{const p=await page.evaluate(id=>window.__surfaceTest.point(id),id);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);};
    const button=kind=>page.locator('[data-surface-action="'+kind+'"]');
    const source=page.locator("[data-surface-source]"),leader=page.locator("[data-surface-target]");
    await page.keyboard.press("m");await source.waitFor({state:"visible"});
    if(touch)await source.selectOption("escort");else await clickShip("escort");
    assert.equal(await source.inputValue(),"escort");
    if(!touch){
      const labels={"zh-CN":"跟随","zh-TW":"跟隨","en-US":"Follow","ja-JP":"追従","es-ES":"Seguir","de-DE":"Folgen","ru-RU":"Следовать"};
      for(const [id,label] of Object.entries(labels)){await page.evaluate(id=>window.__surfaceTest.locale(id),id);assert.equal(await button("follow").textContent(),label);}
      assert.equal((await snap()).calls.length,0);
    }
    if(touch)await button("follow").tap();else await button("follow").click();
    if(touch)await leader.selectOption("player");else await clickShip("player");
    await tick();let s=await snap();assert.equal(s.status,"running");assert.equal(s.order.kind,"follow");assert.equal(s.order.targetId,"player");assert.equal(s.calls.length,1);
    await page.keyboard.press("Escape");assert.equal((await snap()).expanded,false);await tick();
    await page.keyboard.press("m");await source.selectOption("escort");assert.equal((await snap()).order.targetId,"player");
    await button("cover").click();await page.keyboard.press("Escape");assert.equal((await snap()).order.kind,"follow");assert.equal((await snap()).calls.length,1);
    await page.keyboard.press("m");await source.selectOption("escort");await button("cover").click();await leader.selectOption("leader");await tick();
    s=await snap();assert.equal(s.order.targetId,"leader");assert.equal(s.order.kind,"cover");assert.equal(s.calls.length,2);assert.ok(s.phase);
    assert.ok((await page.locator(".map-surface-status").textContent()).trim());
    if(touch) {const panel=await page.locator(".map-surface-orders").boundingBox();assert.ok(panel&&panel.width>0&&panel.x>=0&&panel.x+panel.width<=916);}
    await button("cancel").click();assert.equal((await snap()).order,null);assert.equal((await snap()).calls.length,3);
    report.checks.push({mode:touch?"touch-list":"desktop-markers",calls:(await snap()).calls,coverPhase:s.phase});
    await ctx.close();ctx=undefined;
  }
  assert.deepEqual(report.errors,[]);console.log(JSON.stringify(report));
}finally{
  try{await ctx?.close();await browser?.close();}finally{await server?.close();await writeFile(dir+"/report.json",JSON.stringify(report,null,2)+"\n");}
}
