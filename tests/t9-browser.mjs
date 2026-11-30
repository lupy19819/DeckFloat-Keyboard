import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const checkout = process.env.RIME_ICE_CHECKOUT;
if (!checkout) throw new Error("Set RIME_ICE_CHECKOUT to the pinned checkout");
const child = spawn("bash", ["scripts/run-t9-prototype.sh", checkout, process.env.LIBRIME_PREFIX ?? "", "0"],
  { stdio: ["ignore", "pipe", "inherit"], detached: true });
const exit = once(child, "exit");
let browser;
let timer;
try {
  const url = await Promise.race([
    new Promise((resolve, reject) => {
      let output = "";
      child.stdout.on("data", data => {
        output += data;
        const address = output.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (address) resolve(address[0]);
      });
      timer = setTimeout(() => reject(new Error("prototype startup timed out")), 120_000);
    }),
    exit.then(([code]) => { throw new Error(`prototype exited early: ${code}`); }),
  ]);
  clearTimeout(timer);
  const localChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? (existsSync(localChrome) ? localChrome : undefined) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  const editor = page.locator("#editor");
  await editor.focus();
  const panel = page.locator("#keyboard");
  const action = name => panel.locator(`[data-action="${name}"]`);
  const digits = async sequence => { for (const digit of sequence) await action(digit).tap(); };
  await digits("6442662");
  await page.getByRole("button", { name: "你好吗", exact: true }).waitFor();
  await action("back").tap();
  await action("back").tap();
  const hello = page.getByRole("button", { name: "你好", exact: true });
  await hello.waitFor();
  await action("next").tap();
  await hello.waitFor({ state: "detached" });
  await action("prev").tap();
  await hello.tap();
  await page.waitForFunction(() => document.querySelector("#editor").value === "你好");
  assert.equal(await editor.evaluate(node => node === document.activeElement), true);
  await panel.getByRole("button", { name: "，", exact: true }).tap();
  await digits("38236");
  await action("space").tap();
  await page.waitForFunction(() => document.querySelector("#editor").value === "你好，副本");
  await action("back").tap();
  await page.waitForFunction(() => document.querySelector("#editor").value === "你好，副");
  await digits("98384");
  await page.getByRole("button", { name: "组队", exact: true }).waitFor();
  await action("clear").tap();
  await page.waitForFunction(() => !document.querySelector("#preedit").textContent);
  assert.equal(await editor.inputValue(), "你好，副");

  const cdp = await page.context().newCDPSession(page);
  const drag = async (id, dx, dy) => {
    const b = await page.locator("#" + id).boundingBox();
    const x = Math.round(b.x + b.width / 2);
    const y = Math.round(b.y + b.height / 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + dy }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const start = await panel.boundingBox();
  await drag("move", -160, -140);
  const moved = await panel.boundingBox();
  assert.ok(moved.x < start.x - 100 && moved.y < start.y - 100);
  await drag("width", 60, 0);
  const wider = await panel.boundingBox();
  assert.equal(wider.width, moved.width + 60);
  assert.equal(wider.height, moved.height);
  await drag("height", 0, 70);
  const final = await panel.boundingBox();
  assert.equal(final.width, wider.width);
  assert.equal(final.height, wider.height + 70);
  assert.equal(await editor.inputValue(), "你好，副");
  await page.reload();
  assert.deepEqual(await panel.boundingBox(), final);
  assert.equal(await editor.inputValue(), "");
  await page.setViewportSize({ width: 500, height: 560 });
  await page.waitForFunction(() => {
    const rect = document.querySelector("#keyboard").getBoundingClientRect();
    return rect.right <= document.documentElement.clientWidth + 1 && rect.bottom <= window.innerHeight + 1;
  });
  const fitted = await panel.boundingBox();
  assert.ok(fitted.x + fitted.width <= 501 && fitted.y + fitted.height <= 561);
  assert.ok((await action("2").boundingBox()).height >= 44);
  const unauthorized = await page.request.post(url + "/engine", { data: "state" });
  assert.equal(unauthorized.status(), 403);
  assert.deepEqual(errors, []);
  console.log("PASS real librime browser flow: continuous input / paging / edits / growth / restore / local access");
} finally {
  clearTimeout(timer);
  if (browser) await browser.close();
  if (child.exitCode === null && child.signalCode === null) {
    process.kill(-child.pid, "SIGTERM");
    await exit;
  }
}
