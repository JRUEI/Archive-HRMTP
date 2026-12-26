// 圖卡溢出量測：逐集切到「圖卡 → 段落紀錄」、「精簡總結」與「精華」，量隱藏匯出容器裡每張 1080×1920 原尺寸卡。
// 先開 headless 瀏覽器（--remote-debugging-port=9222）與 npm run dev，見 docs/agent-workflow.md §2。
//   [CDP_PORT=9222] [THEME=dark|light] node scripts/card-probe.mjs [輸出.json] [1-18]
// 有內容卡、精華卡或精簡總結溢出，或餘裕 < 0 時 exit 1。JSON 含每個條目的實際行數，可對照 CardMode.tsx 的 lineCount。
import { writeFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3000';
const THEME = process.env.THEME === 'light' ? 'light' : 'dark';
const CDP_PORT = Number(process.env.CDP_PORT || 9222);
if (!Number.isInteger(CDP_PORT) || CDP_PORT < 1 || CDP_PORT > 65535) {
  console.error(`CDP_PORT 無效（收到「${process.env.CDP_PORT}」），請填入 1–65535 的整數埠號。`);
  process.exit(1);
}
const CDP_ORIGIN = `http://127.0.0.1:${CDP_PORT}`;
const OUT = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : undefined;
const [a, b] = (process.argv[3] || '1-18').split('-').map(Number);
const eps = [];
for (let i = a; i <= (b || a); i++) eps.push(i);

const sleep = ms => new Promise(r => setTimeout(r, ms));
let tab;
try {
  const res = await fetch(`${CDP_ORIGIN}/json/new?about:blank`, { method: 'PUT' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}（該埠可能被未開啟 headless CDP 的瀏覽器或其他程序佔用）`);
  }
  tab = await res.json();
  if (!tab?.webSocketDebuggerUrl || !tab?.id) {
    throw new Error('回應缺少 webSocketDebuggerUrl 或分頁 ID');
  }
} catch (err) {
  const detail = err?.cause?.message || err?.message || String(err);
  console.error(
    `無法連線到 CDP（${CDP_ORIGIN}）：${detail}\n` +
    `請確認已啟動 headless 瀏覽器（--remote-debugging-port=${CDP_PORT}），或改用 CDP_PORT=<埠號> 指定其他埠。`
  );
  process.exit(1);
}
const ws = new WebSocket(tab.webSocketDebuggerUrl);
try {
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error(`無法建立 CDP WebSocket 連線（${tab.webSocketDebuggerUrl}）`));
  });
} catch (err) {
  console.error(`${err.message}\n請確認 headless 瀏覽器（埠 ${CDP_PORT}）仍在執行。`);
  process.exit(1);
}
let seq = 0;
const pending = new Map();
const waiters = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  for (const w of [...waiters]) if (w.method === m.method) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m.params); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, m => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const once = method => new Promise(resolve => waiters.push({ method, resolve }));

async function evaluate(fn, ...args) {
  const r = await send('Runtime.evaluate', {
    expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

// --- 頁面內執行 ---
async function setTheme(theme) {
  const isLight = theme === 'light';
  const currentlyLight = !document.documentElement.classList.contains('dark');
  if (isLight === currentlyLight) return;
  const menuBtn = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '選單');
  if (!menuBtn) throw new Error('找不到選單按鈕');
  menuBtn.click();
  await new Promise(r => setTimeout(r, 250));
  const label = [...document.querySelectorAll('label')].find(x => x.textContent.includes('亮色主題'));
  if (!label) throw new Error('找不到亮色主題開關');
  label.click();
  await new Promise(r => setTimeout(r, 250));
  menuBtn.click();
  await new Promise(r => setTimeout(r, 250));
}

async function switchTo(labels, mode) {
  const btn = t => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === t);
  const hidden = () => [...document.querySelectorAll('div[aria-hidden="true"]')].find(d => d.querySelector('.export-card'));
  for (const l of labels) {
    const el = btn(l);
    if (!el) return false;
    el.click();
    await new Promise(r => setTimeout(r, 350));
  }
  for (let i = 0; i < 150; i++) {
    const cards = hidden()?.querySelectorAll(':scope > .export-card') ?? [];
    const n = cards.length;
    if (mode === 'summary' && n === 1 && cards[0].querySelector('[data-card-body="summary"]')) break;
    if (mode === 'lossless' && n > 2 && cards[1]?.querySelector('[data-card-body="content"]')) break;
    if (mode === 'clips' && n >= 1 && cards[0]?.querySelector('[data-card-body="content"]')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  await document.fonts.ready;
  await new Promise(r => setTimeout(r, 500));
  return true;
}

function measureCards() {
  const hidden = [...document.querySelectorAll('div[aria-hidden="true"]')].find(d => d.querySelector('.export-card'));
  const cards = [...hidden.querySelectorAll(':scope > .export-card')];
  const px = v => parseFloat(v) || 0;
  const linesOf = el => {
    const cs = getComputedStyle(el);
    const lh = px(cs.lineHeight);
    return { fs: px(cs.fontSize), lines: Math.round(el.getBoundingClientRect().height / lh), w: el.clientWidth };
  };

  return cards.map(card => {
    const sheet = card.querySelector('[data-card-sheet="true"]');
    const footer = card.querySelector('[data-card-footer="true"]');
    const cardOverflow = card.scrollHeight - card.clientHeight;
    const sheetOverflow = sheet ? sheet.scrollHeight - sheet.clientHeight : 0;
    const overflow = Math.max(cardOverflow, sheetOverflow);

    const sumBody = card.querySelector('[data-card-body="summary"]');
    if (sumBody) {
      const h1 = card.querySelector('h1');
      const margin = footer ? Math.round(footer.offsetTop - (sumBody.offsetTop + sumBody.offsetHeight)) : 0;
      return {
        overflow,
        type: 'summary',
        margin,
        title: h1 ? { text: h1.textContent, ...linesOf(h1) } : null,
        items: [...sumBody.querySelectorAll('li')].map(li => {
          const d = li.querySelector('div');
          return { kind: 'sum', text: d.textContent, ...linesOf(d) };
        }),
      };
    }

    const contentBody = card.querySelector('[data-card-body="content"]');
    if (!contentBody) {
      return { overflow, type: 'other' };
    }

    const h2 = card.querySelector('h2');
    const items = [];
    for (const child of contentBody.children) {
      if (child.tagName === 'DL') {
        const terms = [...child.children];
        for (let i = 0; i < terms.length; i += 2) {
          const dt = terms[i];
          const dd = terms[i + 1];
          if (dt && dd) {
            items.push({
              kind: 'dl',
              term: dt.textContent,
              dtLines: linesOf(dt).lines,
              text: dd.textContent,
              ...linesOf(dd),
            });
          }
        }
      } else if (child.tagName === 'DIV') {
        for (const p of child.children) {
          items.push({ kind: 'clip', text: p.textContent, ...linesOf(p) });
        }
      } else {
        items.push({ kind: 'p', text: child.textContent, ...linesOf(child) });
      }
    }

    const slack = footer ? Math.round(footer.offsetTop - (contentBody.offsetTop + contentBody.offsetHeight)) : 0;
    return {
      overflow,
      type: 'content',
      title: h2 ? { text: h2.textContent, ...linesOf(h2) } : null,
      items,
      slack,
    };
  });
}

// --- driver ---
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

const result = { base: BASE, theme: THEME, eps: [] };
let bad = 0;
const total = { cards: 0, split: 0, clipCards: 0, maxOverflow: 0, minSlack: Infinity, minSumMargin: Infinity };

console.log(`開始量測（主題：${THEME}，集數：${eps[0]}–${eps[eps.length - 1]}）`);
for (const ep of eps) {
  const nn = String(ep).padStart(2, '0');
  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url: `${BASE}/episodes/ep${nn}/` });
  await loaded;
  await sleep(1800);
  await evaluate(setTheme, THEME);

  await evaluate(switchTo, ['圖卡', '段落紀錄'], 'lossless');
  const lossless = await evaluate(measureCards);

  await evaluate(switchTo, ['精簡總結'], 'summary');
  const summary = (await evaluate(measureCards))[0];

  const hasClips = await evaluate(switchTo, ['精華'], 'clips');
  const clips = hasClips ? await evaluate(measureCards) : [];

  result.eps.push({ ep, lossless, summary, clips });

  const content = lossless.filter(c => c.type === 'content');
  const split = content.filter(c => / \(1\/\d+\)$/.test(c.title?.text || '')).length;
  const losslessOverflow = Math.max(0, ...lossless.map(c => c.overflow));
  const clipsOverflow = clips.length ? Math.max(0, ...clips.map(c => c.overflow)) : 0;
  const maxEpOverflow = Math.max(losslessOverflow, clipsOverflow, summary.overflow);
  const minContentSlack = Math.min(...content.map(c => c.slack));
  const minClipsSlack = clips.length ? Math.min(...clips.map(c => c.slack)) : Infinity;
  const minSlack = Math.min(minContentSlack, minClipsSlack);

  total.cards += content.length;
  total.split += split;
  total.clipCards += clips.length;
  total.maxOverflow = Math.max(total.maxOverflow, maxEpOverflow);
  total.minSlack = Math.min(total.minSlack, minSlack);
  total.minSumMargin = Math.min(total.minSumMargin, summary.margin);

  if (maxEpOverflow > 0 || summary.margin < 0 || minSlack < 0) bad++;
  console.log(
    `ep${nn}: 內容卡 ${content.length}（切開 ${split}），精華卡 ${clips.length}，` +
    `最大溢出 ${maxEpOverflow}，最小餘裕 ${minSlack}，精簡總結餘裕 ${summary.margin}`
  );
}
console.log(
  `合計（${THEME}）：內容卡 ${total.cards}，被切開的段落 ${total.split}，精華卡 ${total.clipCards}，` +
  `最大溢出 ${total.maxOverflow}，最小內容餘裕 ${total.minSlack}，最小總結餘裕 ${total.minSumMargin}，有問題的集數 ${bad}`
);
if (OUT) writeFileSync(OUT, JSON.stringify(result, null, 1), 'utf8');
await fetch(`${CDP_ORIGIN}/json/close/${tab.id}`);
ws.close();
process.exitCode = bad ? 1 : 0;
