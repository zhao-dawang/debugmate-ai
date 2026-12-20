// Offline browser regression: run the full Next app locally, then node scripts/functional-check.mjs <port>.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
const port = Number(process.argv[2] || 3000);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const origin = "http://127.0.0.1:" + port;
const pages = process.argv.includes("--pages");
const mobile = process.argv.includes("--mobile");
const executable = [process.env.CHROME_BIN, join(process.env.PROGRAMFILES || "", "Google/Chrome/Application/chrome.exe"), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
assert(executable, "Set CHROME_BIN to a local Chromium executable.");
const profile = await mkdtemp(join(tmpdir(), "debugmate-functional-"));
let socket, proc;
const pending = new Map();
let serial = 0;
async function until(test, why, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    const result = await test();
    if (result)
      return result;
    await wait(100);
  } while (Date.now() < end);
  throw new Error("Not observed: " + why);
}
function send(method, params = {}, sessionId) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("CDP timeout: " + method)); }, 15000);
    pending.set(id, m => { clearTimeout(timer); m.error ? reject(new Error(m.error.message)) : resolve(m.result); });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}
const q = JSON.stringify, key = "debugmate_logbook_v1";
async function tab() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const cmd = (m, p) => send(m, p, sessionId);
  const ev = async (expression) => {
    const r = await cmd("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await cmd("Page.enable");
  if (mobile) {
    await cmd("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  }
  // All non-demo diagnosis requests are controlled locally, never passed to any model.
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: "(" + function () {
      window.fixtureReady = true;
      const original = window.fetch.bind(window);
      window.fetch = (url, opt) => {
        if (new URL(url instanceof Request ? url.url : url, location.href).pathname !== "/api/diagnose")
          return original(url, opt);
        if (JSON.parse(opt.body).demoMode)
          return original(url, opt);
        if (window.fixture === "hang")
          return new Promise((_, reject) => opt.signal.addEventListener("abort", () => { window.wasAborted = true; reject(new DOMException("Cancelled", "AbortError")); }, { once: true }));
        if (window.fixture === "unavailable")
          return Promise.resolve(Response.json({ error: "测试：诊断服务暂不可用" }, { status: 503 }));
        const event = window.fixture === "error" ? 'event: error\ndata: {"error":"测试：生成中断"}\n\n' : 'event: status\ndata: {"stage":"generating","label":"测试中"}\n\n';
        return Promise.resolve(new Response(event, { headers: { "Content-Type": "text/event-stream" } }));
      };
    }.toString() + ")()" });
  await cmd("Page.navigate", { url: origin + (pages ? "/debugmate-ai/" : "/") });
  const ready = () => until(() => ev("document.readyState==='complete' && [...document.querySelectorAll('header button')].some(b=>Object.keys(b).some(k=>k.startsWith('__reactProps$')))"), "hydrated render", 60000);
  await ready();
  assert.equal(await ev("window.fixtureReady"), true, "local fixtures must be active before starting diagnosis");
  const body = () => ev("document.body.innerText");
  const see = (s) => until(async () => (await body()).includes(s), s);
  const click = (s, scope = "body", exact = true) => until(() => ev("(()=>{const b=[...document.querySelectorAll(" + q(scope + " button") + ")].find(b=>b.getClientRects().length && !b.disabled && (" + (exact ? "b.innerText.trim()===" : "b.innerText.includes(") + q(s) + (exact ? "" : ")") + "));if(b){b.focus();b.click();return true}return false})()"), "click " + s);
  const fill = async (sel, v) => { await until(() => ev("(()=>{const el=document.querySelector(" + q(sel) + ");if(!el)return false;Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el," + q(v) + ");el.dispatchEvent(new Event('input',{bubbles:true}));return true})()"), "fill " + sel); };
  return { ev, cmd, see, click, fill, ready, body, targetId };
}
const prompt = "5V 电源板上电后指示灯不亮，稳压芯片发烫，手头有万用表。";
async function diagnose(t) { await t.fill("#fault-description", prompt); await t.click(pages ? "查看演示清单" : "开始诊断"); }
async function saveDemo(t) {
  if (!pages)
    await t.click("离线演示", "header");
  await diagnose(t);
  await t.click("存进经验本");
  await t.fill("#log-title", "回归记录");
  await t.fill("#log-note", "待验证备注");
  await t.ev("window.origWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===" + q(key) + ")throw new DOMException('test','QuotaExceededError');return window.origWrite.call(this,k,v)}");
  await t.click("确认保存", '[role="dialog"]');
  await t.see("经验本操作失败");
  assert.equal(await t.ev("document.querySelector('#log-note').value"), "待验证备注");
  assert.equal(await t.ev("localStorage.getItem(" + q(key) + ")"), null);
  await t.ev("Storage.prototype.setItem=window.origWrite");
  await t.click("确认保存", '[role="dialog"]');
  await t.see("已保存到");
}
const tests = {
  async stream() {
    const t = await tab();
    await diagnose(t);
    try {
      await t.see("诊断连接已中断");
    }
    catch (e) {
      throw new Error(e.message + "; workspace: " + (await t.body()).slice(0, 1100));
    }
    await t.ev("window.fixture='error'");
    await diagnose(t);
    await t.see("测试：生成中断");
    await t.ev("window.fixture='unavailable'");
    await diagnose(t);
    await t.see("测试：诊断服务暂不可用");
    await t.ev("window.fixture='hang'");
    await diagnose(t);
    await t.click("新建排查");
    await until(() => t.ev("window.wasAborted===true"), "request cancelled");
    assert(!(await t.body()).includes("本次诊断未能完成"));
  },
  async logbook() {
    const t = await tab();
    await saveDemo(t);
    await t.click("经验本", 'nav[aria-label="主导航"]', false);
    await t.see("我的调试经验本（1）");
    await t.click("回归记录", "article", false);
    await t.click("编辑解决备注");
    await t.fill("article textarea", "实测备注");
    await t.click("保存备注");
    await t.see("实测备注");
    await t.cmd("Page.reload");
    await t.ready();
    await t.see("实测备注");
    const other = await tab();
    await other.click("经验本", 'nav[aria-label="主导航"]', false);
    await other.see("我的调试经验本（1）");
    await t.click("回归记录", "article", false);
    await t.click("删除", "article");
    await t.click("确认删除", "article");
    await t.see("我的调试经验本（0）");
    await other.see("我的调试经验本（0）");
  },
  async visitor() {
    const t = await tab();
    const nav = 'nav[aria-label="主导航"]';
    await t.see("硬件排错，不再盲目试错");
    assert.equal(await t.ev('document.querySelector("label[for=fault-description]").innerText'), "故障描述");
    await t.click("百科", nav, false);
    await t.see("硬件故障百科");
    assert.equal(await t.ev("location.hash"), "#knowledge");
    assert.match(await t.ev('document.querySelector("nav [aria-current=page]").innerText'), /百科/);
    await t.ev("history.back();true");
    await t.see("硬件排错，不再盲目试错");
    await t.ev("history.forward();true");
    await t.see("硬件故障百科");
    await t.cmd("Page.reload");
    await t.ready();
    await t.see("硬件故障百科");
    await t.click("首页", nav);
    if (!pages) await t.click("离线演示", "header");

    await t.click("万用表·电烙铁", "main");
    await t.click("万用表", "main");
    await t.click("电烙铁", "main");
    await t.click("收起", "main");
    await t.click("串口接上收不到数据", "main", false);
    await t.see("主板供电正常但串口无输出数据排查");
    assert.equal(await t.ev("document.querySelectorAll(" + q('ol[aria-label="全部排查步骤"] li') + ").length"), 1);
    assert.match(await t.ev("document.querySelector('[data-guided-step-heading]').parentElement.innerText"), /目视\/无需工具/);
    await t.see("不显示需要USB转TTL模块、万用表的步骤");
    assert(!(await t.body()).includes("测量串口 TX 空闲电平与电平标准"));

    if (pages) {
      assert.equal(await t.ev('document.querySelectorAll("input[aria-label*=追问照片]").length'), 0);
      await t.see("前往魔搭识图");
    } else {
      assert.equal(await t.ev('document.querySelectorAll("input[aria-label*=追问照片]").length'), 2);
      await t.see("附新照片 0/2");
    }
    await t.fill('textarea[aria-label="新的排查结果"]', "已断电，只核对了接线外观，未使用仪表。");
    if (!pages) {
      await t.ev("window.savedFetch=window.fetch;window.fetch=async (...args)=>{const res=await window.savedFetch(...args);await new Promise(resolve=>window.finishReply=resolve);return res}");
    }
    await t.click("继续下一步排查");
    if (!pages) {
      await until(() => t.ev("typeof window.finishReply==='function'"), "pending reply");
      await t.fill('textarea[aria-label="新的排查结果"]', "下一次测量草稿");
      await t.ev("window.finishReply();window.fetch=window.savedFetch;true");
    }
    await t.see("第 2 轮诊断");
    if (!pages) {
      assert.equal(await t.ev('document.querySelector("textarea[aria-label=新的排查结果]").value'), "下一次测量草稿");
    }
    if (mobile) assert.equal(await t.ev("innerWidth===390 && document.documentElement.scrollWidth<=390"), true);

    await t.click("存进经验本");
    await until(() => t.ev("document.activeElement?.id==='log-title'"), "native dialog title focus");
    await t.ev("document.querySelector('nav button').focus();true");
    assert.equal(await t.ev("document.querySelector('dialog').contains(document.activeElement)"), true);
    await t.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await t.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await until(() => t.ev("!document.querySelector('dialog') && document.activeElement?.innerText==='存进经验本'"), "Escape restored focus");
  },
  async guided() {
    const t = await tab();
    if (!pages) await t.click("离线演示", "header");
    if ((await t.body()).includes("仅目视")) {
      await t.click("仅目视", "main");
      await t.click("万用表", "main");
      await t.click("收起", "main");
    }
    await diagnose(t);
    const guide = 'section[data-guided-steps]';
    const title = () => t.ev("document.querySelector('[data-guided-step-heading]')?.innerText");
    const panel = () => t.ev("document.querySelector('[data-guided-step-heading]')?.parentElement.innerText");
    await until(async () => (await title())?.includes("断电测电源对地是否短路"), "first executable step");
    assert.equal(
      await t.ev("(()=>{const s=document.querySelector('section[data-guided-steps]');const h=document.querySelector('[data-guided-step-heading]');return Boolean(s&&h&&h.id&&s.getAttribute('aria-labelledby')===h.id)})()"),
      true,
      "guided section aria-labelledby must match dynamic heading id",
    );
    assert.match(await panel(), /工具：万用表/);
    assert.match(await panel(), /正常参考/);
    assert.match(await panel(), /如果异常/);
    const viewport = await until(() => t.ev(`(() => {
      const heading=document.querySelector('[data-guided-step-heading]');
      if(!heading) return null;
      const card=heading.parentElement;
      const normal=[...card.querySelectorAll('strong')].find(p=>p.innerText==='正常参考');
      const tools=[...card.querySelectorAll('span')].find(p=>p.innerText.startsWith('工具：'));
      const safety=[...document.querySelectorAll('span')].find(p=>p.innerText==='动手前的安全提醒')?.nextElementSibling
        || [...document.querySelectorAll('span')].find(p=>p.innerText==='动手前的安全提醒')?.parentElement?.nextElementSibling;
      if(!normal||!tools||!safety) return null;
      const bounds=[safety,heading,tools,normal.parentElement].map(x=>[Math.round(x.getBoundingClientRect().top),Math.round(x.getBoundingClientRect().bottom)]);
      return bounds.every(([a,b])=>a>=0&&b<=innerHeight) ? {width:innerWidth,height:innerHeight,bounds} : null;
    })()`), "safety, action, tool and expected result in first viewport");
    console.log("Guided first viewport", JSON.stringify(viewport));
    if (process.env.DEBUGMATE_PROOF_DIR) {
      const screenshot = await t.cmd("Page.captureScreenshot", { format: "png" });
      await writeFile(join(process.env.DEBUGMATE_PROOF_DIR, (pages ? "Pages-" : "Full-") + (mobile ? "390" : "desktop") + ".png"), Buffer.from(screenshot.data, "base64"));
    }

    await t.click("符合正常参考", guide);
    await until(async () => (await title())?.includes("核对稳压芯片"), "advanced to step 2");
    await t.click("发现异常", guide);
    await t.see("先处理异常 · 第 2 步");
    await t.see("先按这条处理");
    await t.click("确认无短路后短时上电", 'ol[aria-label="全部排查步骤"]', false);
    await t.see("后续步骤只可查看");
    assert(!(await panel()).includes("拿不准"), "later preview shouldn't expose outcome controls");
    await t.click("回到异常步骤", guide);
    await t.see("你的记录：发现异常");

    await t.click("存进经验本");
    await t.fill("#log-title", "排查记录验证");
    await t.click("确认保存", '[role="dialog"]');
    await t.see("已保存到");
    await t.click("经验本", "header", false);
    await t.click("排查记录验证", "article", false);
    await t.see("记录：发现异常");
    await t.see("记录：符合正常参考");
    await t.click("工作台", "header", false);
    await t.see("你的记录：发现异常");

    await t.click("重新检查", guide);
    await t.see("已记录 1/3 步");
    await t.click("符合正常参考", guide);
    await until(async () => (await title())?.includes("确认无短路后短时上电"), "advanced after correcting observation");
    await t.click("符合正常参考", guide);
    await t.see("本轮可做的检查已记录");
    await t.fill('textarea[aria-label="新的排查结果"]', "只记录了检查状态，暂无可提供的量化数据。");
    await t.click("继续下一步排查");
    await t.see("第 2 轮诊断");
    await t.click("历史第 1 轮", "main", false);
    await t.see("符合正常参考");
  }
};
try {
  proc = spawn(executable, ["--headless", "--remote-debugging-port=0", "--user-data-dir=" + profile, "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--window-size=1280,840", "about:blank"], { stdio: "ignore", windowsHide: true });
  const dev = await until(() => readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null), "test Chrome");
  const [debugPort, path] = dev.trim().split(/\r?\n/);
  socket = new WebSocket("ws://127.0.0.1:" + debugPort + path);
  await new Promise((res, rej) => { socket.onopen = res; socket.onerror = rej; });
  socket.onmessage = e => { const m = JSON.parse(e.data), p = pending.get(m.id); if (p) {
    pending.delete(m.id);
    p(m);
  } };
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    if (pages && name === "stream")
      continue;
    try {
      await fn();
      console.log("PASS", name);
    }
    catch (e) {
      console.error("FAIL", name, e.message);
      failed++;
    }
  }
  process.exitCode = failed ? 1 : 0;
}
finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: ++serial, method: "Browser.close" }));
    socket.close();
  }
  if (proc && proc.exitCode === null)
    await Promise.race([new Promise(r => proc.once("exit", r)), wait(5000)]);
  if (proc && proc.exitCode === null)
    proc.kill();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
}
