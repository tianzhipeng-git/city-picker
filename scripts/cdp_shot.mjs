// 无头 Chrome CDP 截图工具: 打开首页 → 点击第一行 → 截详情抽屉。
// 用法: 先启动 chrome --headless=new --remote-debugging-port=9333, 再 node scripts/cdp_shot.mjs
import { writeFileSync } from "node:fs";

const PORT = 9333;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
try {
  const r = await fetch(`${base}/json/new?about:blank`, { method: "PUT" });
  target = await r.json();
} catch {
  target = (await (await fetch(`${base}/json/list`)).json())[0];
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const call = (method, params = {}) => new Promise((res) => {
  const id = nextId++;
  pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});

ws.addEventListener("open", async () => {
  await call("Page.enable");
  await call("Page.navigate", { url: "http://localhost:5180/" });
  await sleep(6000);
  await call("Runtime.evaluate", { expression: "document.querySelector('tbody tr')?.click()" });
  await sleep(2500);
  const shot = await call("Page.captureScreenshot", { format: "png" });
  writeFileSync("/tmp/city_picker_shots/detail.png", Buffer.from(shot.result.data, "base64"));
  console.log("saved /tmp/city_picker_shots/detail.png");
  process.exit(0);
});
setTimeout(() => { console.error("timeout"); process.exit(1); }, 30000);
