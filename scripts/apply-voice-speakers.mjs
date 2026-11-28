// 把 voice-speakers.py 的結果寫回集數檔的說話者欄位（只改 [說話者]，其他一個字都不動）。
//   node scripts/apply-voice-speakers.mjs 16          → 只印要改的列與待查（不寫檔）
//   node scripts/apply-voice-speakers.mjs 16 --write  → 寫回 content/episodes/ep16.md
// 只改 |margin| ≥ 0.12 且跟現有標籤不同的列（ep16 用文字確定的 74 列測過：主持人 ≥ +0.13、來賓 ≤ -0.14）。
// 兩人同時說（＆）、工作人員不動；|margin| < 0.12 的列印成待查，交給耳朵。
import { readFileSync, writeFileSync } from 'node:fs';

const TH = 0.12;
const n = process.argv[2].padStart(2, '0');
const write = process.argv.includes('--write');
const file = `content/episodes/ep${n}.md`;
const { rows } = JSON.parse(readFileSync(`scratch/voice-ep${n}.json`, 'utf8'));
const src = readFileSync(file, 'utf8');
const eol = src.includes('\r\n') ? '\r\n' : '\n';
const lines = src.split(/\r?\n/);
const start = lines.findIndex(l => /^## 【完整逐字稿】/.test(l));
const LINE = /^(\[(\d+:\d{2}(?:\.\d)?)\] \[)([^\]]+)(\] .*)$/;

const rowIdx = [];
for (let k = start + 1; k < lines.length; k++) if (LINE.test(lines[k])) rowIdx.push(k);

const changes = [], check = [];
for (const r of rows) {
  const k = rowIdx[r.i];
  const m = LINE.exec(lines[k]);
  if (!m || m[2] !== r.t || m[3] !== r.cur) throw new Error(`第 ${r.i} 列 ${r.t} 對不上，檔案改過了，重跑 voice-speakers.py`);
  if (r.cur.includes('＆') || r.cur === '工作人員') continue;
  if (Math.abs(r.margin) < TH) { check.push(r); continue; }
  if (r.pred !== r.cur) { changes.push(r); lines[k] = m[1] + r.pred + m[4]; }
}

for (const r of changes) console.log(`改 ${r.t.padStart(7)} ${r.margin >= 0 ? '+' : ''}${r.margin.toFixed(2)} ${r.cur} → ${r.pred}  ${r.text.slice(0, 40)}`);
console.log(`\n要改 ${changes.length} 列；待查（|margin| < ${TH}）${check.length} 列，其中 1 秒以上 ${check.filter(r => r.dur >= 1).length} 列`);

if (write) {
  const out = lines.join(eol);
  // 自我檢查：把兩邊的說話者欄位抹平後要一模一樣
  const strip = s => s.split(/\r?\n/).map(l => l.replace(LINE, '$1$4')).join('\n');
  if (strip(out) !== strip(src)) throw new Error('說話者以外的內容變了，不寫');
  writeFileSync(file, out, 'utf8');
  console.log(`已寫回 ${file}`);
}
