'use client';

import { useState, useRef, useEffect } from 'react';
import { EpisodeData, EpisodeCard, EpisodeClip } from '@/lib/markdown';
import { HOST, ClipLine, clipLines, clipLength, shortName } from '@/lib/clips';
import { ChevronLeft, ChevronRight, Download, Play } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from 'next-themes';


interface PaginatedCard {
  tag: string;
  title: string;
  content: string[];
  contentChunk: string[];
  displayTitle: string;
  scale: number;
}

interface RenderableCard {
  type: 'cover' | 'content' | 'summary' | 'ending';
  tag?: string;
  title?: string;
  time?: string;
  content?: string[];
  contentChunk?: string[];
  displayTitle?: string;
  scale?: number;
  // 精華卡：對話段落、第一張的起訖與長度、卡片編號（精華沒有封面封底，編號從 1 起）
  segs?: ClipLine[];
  meta?: string;
  no?: number;
  total?: number;
  /** 精華卡是第幾段（0 起）：精華分頁按「查看圖卡」時翻到那段的第一張 */
  clip?: number;
}

interface ExportableCardProps {
  card: RenderableCard;
  index: number;
  isPreview?: boolean;
  episode: EpisodeData;
  isDark: boolean;
  totalCards: number;
}

// --- Card Style Constants (inline styles required for html-to-image export) ---
const CARD_STYLES = {
  // Shared
  footer: { fontSize: '30px', fontWeight: 300 as const, color: '#aaa', margin: 0, letterSpacing: '0.03em' },
  footerDivider: (isDark: boolean) => ({ borderTop: `1px solid ${isDark ? '#444' : '#E5E7EB'}`, paddingTop: '32px', flexShrink: 0 as const }),
  serif: (size: number, weight: number, color: string) => ({
    fontFamily: 'var(--font-serif)', fontSize: `${size}px`, fontWeight: weight, color, lineHeight: 1.35 as const, margin: 0,
  }),
  // Cover
  coverGoldBar: { width: '56px', height: '4px', background: '#E8C97A', marginTop: '60px', marginBottom: '24px' },
  coverBadge: { background: 'rgba(232,201,122,0.12)', border: '1px solid rgba(232,201,122,0.3)', color: '#E8C97A', padding: '10px 22px', borderRadius: '6px', fontSize: '26px', fontWeight: 700 as const, letterSpacing: '0.05em' },
  // Content card
  contentBody: (isDark: boolean) => ({
    background: isDark ? '#262626' : '#FFFFFF', borderRadius: '16px', padding: '48px 56px',
    boxShadow: '0 4px 20px rgba(0,0,0,0.03)', marginBottom: '32px', flex: 1 as const,
    display: 'flex' as const, flexDirection: 'column' as const, justifyContent: 'flex-start' as const,
  }),
  paragraph: (color: string, scale = 1) => ({ fontSize: `${P_FS * scale}px`, color, lineHeight: P_LH, marginBottom: `${P_MARGIN}px` }),
  bigNumber: (isDark: boolean) => ({
    position: 'absolute' as const, top: '140px', right: '60px',
    fontFamily: 'var(--font-serif)', fontSize: '320px', fontWeight: 900 as const,
    color: isDark ? '#222' : '#EBEBEB', lineHeight: 1, zIndex: 0, userSelect: 'none' as const,
  }),
} as const;

const PAGE_BTN =
  'inline-flex size-11 shrink-0 items-center justify-center border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';

// --- Color System Mapping ---
const getTagStyle = (isDark: boolean) => {
  return {
    background: isDark ? '#27272a' : 'rgba(147,51,234,0.1)', // zinc-800 or purple tinted
    color: isDark ? '#c084fc' : '#9333ea', // vibrant brand-purple
  };
};

// --- Auto Pagination ---
// 分頁用「排版高度估算」而不是字數權重：依欄寬算折行數 × 字級 × 行高 + margin。
// 以下常數必須跟 CARD_STYLES 與 ExportableCard 的 inline style 一致，改版面時要一起改。
const CARD_H = 1920;
const CARD_PAD_Y = 72;
const CONTENT_W = 1080 - 80 * 2;        // 920，標題可用寬
const BODY_W = CONTENT_W - 56 * 2;      // 808，灰底內文框可用寬
const TAG_BLOCK = 79 + 72;              // 標籤列高（14×2 內距 + 34px 字）+ marginBottom
const TITLE_FS = 64;
const TITLE_LINE = TITLE_FS * 1.35;     // 86.4
const TITLE_GAP = 48 + 4 + 52;          // 標題下 margin + 分隔線 + 分隔線下 margin
const BODY_CHROME = 32 + 48 * 2;        // 內文框 marginBottom + 上下內距
const FOOTER_BLOCK = 78;                // 頁尾框線 + paddingTop + 30px 字
const SAFETY = 24;                      // 安全邊界，估算誤差的緩衝

const P_FS = 42, P_LH = 1.8;            // 段落與條列
const P_MARGIN = 28;                    // 段落 marginBottom
// 連續的 * 會被 markdown 併成同一個 loose list，每個 li 內層再包一層 <p>。
// 實測 li 高 = 行數 × 行高，條目間距是 28（內層 p 的 28 與 li 的 16 合併取大），
// ul 自己的 32px marginBottom 整串只算一次（見 bodyBudget 的 UL_MARGIN）。
const LI_MARGIN = 28;
const UL_MARGIN = 32;

// 不能放行首的字（標點禁則），放不下時連前一字一起換行。小假名與長音各瀏覽器規則不一，一律當成不能放行首
const NO_START = /[，。、：；！？」』）》〉】…‥・ー～〜ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u;
// 不能放行尾的字，後一字要跟著它
const NO_END = /[「『（《〈【]/u;

// 半形字寬（em）。英數字在 iPhone 走 SF Pro、其他平台走 Noto Sans TC，取偏寬的值
function asciiWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += 0.3;
    else if (/[ijlftrI.,:;'!|()[\]/-]/.test(ch)) w += 0.42;
    else if (/[MWmw%@]/.test(ch)) w += 1;
    else if (/[A-Z]/.test(ch)) w += 0.75;
    else w += 0.62;
  }
  return w;
}

// 估算前先剝掉 markdown 記號，只算畫面上看得見的字
function stripMarks(text: string): string {
  return text.replace(/^\*\s+/, '').replace(/\*\*/g, '');
}

// 逐字模擬折行：全形字 1 字寬，英數字與「——」整段不拆，禁則字黏在前一段，放不下就整段換行。
// 用平均值（每行字數 − 0.5）會把剛好排滿的段落多估一行，整張卡被切成兩張（見 docs/agent-workflow.md）
function lineCount(text: string, colWidth: number, fontSize: number): number {
  const max = colWidth / fontSize + 1e-6;
  const segs: { w: number; space: boolean }[] = [];
  let glueNext = false;
  for (const [s] of text.matchAll(/ +|[!-~]+|—+|[\s\S]/gu)) {
    const space = s[0] === ' ';
    const w = /^[!-~ ]/.test(s) ? asciiWidth(s) : s.length;
    const prev = segs[segs.length - 1];
    if (!space && prev && !prev.space && (glueNext || NO_START.test(s[0]))) prev.w += w;
    else segs.push({ w, space });
    glueNext = NO_END.test(s[s.length - 1]);
  }
  let lines = 1;
  let used = 0;
  for (const { w, space } of segs) {
    if (space) { used = Math.min(max, used + w); continue; } // 行尾空白懸在行外，不會擠出新行
    if (used > 0 && used + w > max) { lines++; used = 0; }
    used += w;
    while (used > max) { lines++; used -= max; } // 比整行還寬的一段（超長英文字）只能硬切
  }
  return lines;
}

// 單一條目在卡片上實際佔掉的高度（內文框是 flex column，margin 不會合併，直接相加）
function blockHeight(item: string, scale = 1): number {
  const text = stripMarks(item);
  const fs = P_FS * scale;
  if (item.startsWith('* ')) {
    return lineCount(text, BODY_W, fs) * fs * P_LH + LI_MARGIN;
  }
  return lineCount(text, BODY_W, fs) * fs * P_LH + P_MARGIN;
}

// 灰底內文框的可用高度。標題行數要實際算，1 行跟 2 行差 86px
function bodyBudget(title: string): number {
  const titleLines = lineCount(title, CONTENT_W, TITLE_FS);
  return CARD_H - CARD_PAD_Y * 2 - TAG_BLOCK - titleLines * TITLE_LINE
    - TITLE_GAP - BODY_CHROME - FOOTER_BLOCK - UL_MARGIN - SAFETY;
}

function packChunks(items: string[], budget: number): string[][] {
  const chunks: string[][] = [];
  let cur: string[] = [];
  let used = 0;
  for (const item of items) {
    const h = blockHeight(item);
    if (cur.length > 0 && used + h > budget) {
      chunks.push(cur);
      cur = [];
      used = 0;
    }
    cur.push(item);
    used += h;
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

// 貪婪切會把內容全塞進前幾張、最後一張只剩一兩條留一大片白。
// 先用完整預算貪婪切一次得到張數 k，再二分搜「還能維持 k 張的最小高度上限」，用那個上限重切。
function evenPack<T>(pack: (cap: number) => T[][], budget: number, floor: number): T[][] {
  const k = pack(budget).length;
  if (k <= 1) return pack(budget);
  let lo = floor;
  let hi = budget;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (pack(mid).length <= k) hi = mid;
    else lo = mid;
  }
  return pack(hi);
}

function evenChunks(items: string[], budget: number): string[][] {
  return evenPack(cap => packChunks(items, cap), budget, Math.max(...items.map(i => blockHeight(i))));
}

// 「(1/9)」這種分頁後綴會讓標題多一行，預算得照切開後的標題算，所以反覆到張數收斂
function settle<T>(title: string, split: (budget: number) => T[][]) {
  let chunks = split(bodyBudget(title));
  for (let pass = 0; pass < 3; pass++) {
    const suffix = chunks.length > 1 ? ` (${chunks.length}/${chunks.length})` : '';
    const next = split(bodyBudget(title + suffix));
    const settled = next.length === chunks.length;
    chunks = next;
    if (settled) break;
  }
  const suffix = chunks.length > 1 ? ` (${chunks.length}/${chunks.length})` : '';
  return { chunks, budget: bodyBudget(title + suffix) };
}

// --- 精華卡 ---
// 對話 36px、精華句 40px 粗體加左色條；名字是行內 28px 加 16px 間距，估算時換成等寬的全形空白
const C_FS = 36, C_LH = 1.7, C_MARGIN = 20;
const CQ_FS = 40, CQ_LH = 1.65, CQ_MARGIN = 6 + 28, CQ_INSET = 6 + 24;
const META_H = 28 * 1.5 + 30;
const NAME_FS = 28, NAME_GAP = 16;

function segHeight(seg: ClipLine): number {
  const fs = seg.isQuote ? CQ_FS : C_FS;
  const name = '　'.repeat(Math.ceil((shortName(seg.speaker).length * NAME_FS + NAME_GAP) / fs));
  // [笑聲] 這類標記排成 0.85em，實寬約 2.4 字；照原字算會多估一行、整段被擠到下一張
  const text = name + seg.text.replace(/\[([^\]]*)\]/g, '$1.');
  return seg.isQuote
    ? lineCount(text, BODY_W - CQ_INSET, fs) * fs * CQ_LH + CQ_MARGIN
    : lineCount(text, BODY_W, fs) * fs * C_LH + C_MARGIN;
}

// 一列一列往下排，同一人連續的列在同一張卡上併成一段；
// 個人回整段都是主持人，先併好再分頁的話一段就超過一張卡
function packClip(lines: ClipLine[], cap: number): ClipLine[][] {
  const pages: ClipLine[][] = [[]];
  let used = META_H;
  for (const line of lines) {
    let page = pages[pages.length - 1];
    const last = page[page.length - 1];
    const merge = last && !last.isQuote && !line.isQuote && last.speaker === line.speaker;
    const seg = merge ? { ...last, text: last.text + line.text } : { ...line };
    const h = merge ? segHeight(seg) - segHeight(last) : segHeight(seg);
    if (page.length && used + h > cap) {
      pages.push(page = [{ ...line }]);
      used = segHeight(line);
      continue;
    }
    if (merge) page[page.length - 1] = seg;
    else page.push(seg);
    used += h;
  }
  return pages;
}

function paginateClips(clips: EpisodeClip[], episode: EpisodeData): RenderableCard[] {
  const cards: RenderableCard[] = [];
  for (const [ci, clip] of clips.entries()) {
    const lines = clipLines(clip, episode.transcript);
    const { chunks } = settle(clip.title, budget =>
      evenPack(cap => packClip(lines, cap), budget, Math.max(...lines.map(segHeight)) + META_H));
    chunks.forEach((segs, i) => cards.push({
      type: 'content', tag: '精華', segs, clip: ci,
      meta: i === 0 ? `${clip.start}–${clip.end}　${clipLength(clip)}` : undefined,
      displayTitle: chunks.length > 1 ? `${clip.title} (${i + 1}/${chunks.length})` : clip.title,
    }));
  }
  return cards.map((card, i) => ({ ...card, no: i + 1, total: cards.length }));
}

// 字級每次縮 1%，縮到估算高度放得進預算為止。不能用平方根一次算：
// 行數是整數，縮完常還多一行（實測精簡總結因此上下被裁 35～56px）
function fitScale(heightAt: (s: number) => number, budget: number, min: number): number {
  let s = 1;
  while (s > min && heightAt(s) > budget) s -= 0.01;
  return Math.max(min, s);
}

// 單一條目本身就超過一張卡時縮字級
function chunkScale(chunk: string[], budget: number): number {
  return fitScale(s => chunk.reduce((a, i) => a + blockHeight(i, s), 0), budget, 0.7);
}

// 精簡總結是一張塞完、不能分頁的海報，超出只會被 overflow:hidden 默默裁掉，
// 畫面上完全看不出來，所以同樣估高度再縮字級。
const SUM_TITLE_W = CONTENT_W - 40 * 2;   // h1 左右各 40 內距
const SUM_LI_W = CONTENT_W - 56 * 2 - 2 - 60; // 內文框內寬扣掉 ✦ 與 gap
const SUM_LI_FS = 37, SUM_LI_LH = 1.65, SUM_LI_MARGIN = 36;
const SUM_CHROME = 116 + 60 + 130 + 102;  // 標籤列 + 標題下 margin + 內文框內距框線 + 頁尾

function summaryScale(points: string[], title: string): number {
  const titleLines = lineCount(title, SUM_TITLE_W, 64);
  const budget = CARD_H - 80 * 2 - SUM_CHROME - titleLines * (64 * 1.4) - SAFETY;
  return fitScale(s => points.reduce((a, p, i) =>
    a + lineCount(p, SUM_LI_W, SUM_LI_FS * s) * SUM_LI_FS * s * SUM_LI_LH
      + (i === points.length - 1 ? 0 : SUM_LI_MARGIN * s), 0), budget, 0.6);
}

function paginateCards(cards: EpisodeCard[]) {
  const paginated: PaginatedCard[] = [];

  cards.forEach(card => {
    // 只超出一點點（字級縮 10% 內放得下）就縮字級塞成一張，不要為了幾十 px 切成兩張半空的
    const wholeBudget = bodyBudget(card.title);
    const wholeHeight = (s: number) => card.content.reduce((a, i) => a + blockHeight(i, s), 0);
    const wholeScale = fitScale(wholeHeight, wholeBudget, 0.9);
    if (wholeHeight(wholeScale) <= wholeBudget) {
      paginated.push({ ...card, contentChunk: card.content, displayTitle: '', scale: wholeScale });
      return;
    }
    const { chunks, budget } = settle(card.title, b => evenChunks(card.content, b));
    chunks.forEach(chunk => {
      paginated.push({ ...card, contentChunk: chunk, displayTitle: '', scale: chunkScale(chunk, budget) });
    });
  });

  // Number them if split
  const titleCounts: Record<string, number> = {};
  paginated.forEach(card => {
    titleCounts[card.title] = (titleCounts[card.title] || 0) + 1;
  });

  const titleCurrentIndex: Record<string, number> = {};
  
  for (let i = 0; i < paginated.length; i++) {
    const title = paginated[i].title;
    const totalForTitle = titleCounts[title];
    
    if (totalForTitle > 1) {
      titleCurrentIndex[title] = (titleCurrentIndex[title] || 0) + 1;
      paginated[i].displayTitle = `${title} (${titleCurrentIndex[title]}/${totalForTitle})`;
    } else {
      paginated[i].displayTitle = title;
    }
  }

  return paginated;
}

// --- Reusable Component for 1080x1920 Card ---
const ExportableCard = ({ card, index, isPreview = false, episode, isDark, totalCards }: ExportableCardProps) => {
  if (!card) return null;
  
  // Cover Card
  if (card.type === 'cover') {
    return (
      <div className={`export-card ${isPreview ? 'absolute inset-0' : 'relative'} w-[1080px] h-[1920px] bg-[#111111] overflow-hidden box-border flex flex-col p-[80px]`} style={{ fontFamily: 'var(--font-card-export)' }}>
        <div style={CARD_STYLES.coverGoldBar}></div>
        <div style={{ marginBottom: 'auto' }}>
          <span className="whitespace-nowrap" style={CARD_STYLES.coverBadge}>
            節目拆解 / 完整收錄
          </span>
        </div>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '84px', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.35, margin: '0 0 40px 0' }}>
          {episode.title}
        </h1>
        <div style={{ borderLeft: '4px solid #E8C97A', paddingLeft: '32px', marginBottom: '120px' }}>
          <p style={{ fontSize: '32px', fontWeight: 300, color: '#aaa', margin: 0, lineHeight: 1.6 }}>
            第 {episode.episodeNumber} 回精華完整收錄。
          </p>
        </div>
        <div style={{ borderTop: '1px solid #2A2A2A', paddingTop: '36px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={CARD_STYLES.footer}>「はるまとぺーじ」</p>
        </div>
      </div>
    );
  }

  // Ending Card
  if (card.type === 'ending') {
    return (
      <div className={`export-card ${isPreview ? 'absolute inset-0' : 'relative'} w-[1080px] h-[1920px] bg-[#111111] overflow-hidden box-border flex flex-col justify-center p-[80px]`} style={{ fontFamily: 'var(--font-card-export)' }}>
        <div style={{ border: '1px solid rgba(232,201,122,0.3)', borderRadius: '16px', padding: '52px', marginBottom: '80px' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: '80px', color: 'rgba(232,201,122,0.2)', lineHeight: 0.8, marginBottom: '20px', fontWeight: 900 }}>&ldquo;</div>
          <p style={{ fontFamily: 'var(--font-serif)', fontSize: '38px', fontWeight: 700, color: '#E8C97A', lineHeight: 1.7, margin: '0 0 28px 0' }}>
            本集內容到此結束。
          </p>
          <p style={{ fontSize: '26px', fontWeight: 300, color: '#888', margin: 0 }}>— はるまとぺーじ</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <div style={{ flex: 1, height: '1px', background: '#2A2A2A' }}></div>
          <span style={{ fontSize: '24px', fontWeight: 700, color: '#555', letterSpacing: '0.2em' }}>END</span>
          <div style={{ flex: 1, height: '1px', background: '#2A2A2A' }}></div>
        </div>
      </div>
    );
  }

  // Summary Card (Standalone Poster Style)
  if (card.type === 'summary') {
    const ss = card.scale ?? 1;
    return (
      <div className={`export-card ${isPreview ? 'absolute inset-0' : 'relative'} w-[1080px] h-[1920px] overflow-hidden box-border flex flex-col justify-center p-[80px]`} style={{ background: isDark ? '#111' : '#F9FAFB', fontFamily: 'var(--font-card-export)' }}>
        <div style={{ position: 'absolute', top: '-10%', right: '-10%', width: '800px', height: '800px', background: isDark ? 'radial-gradient(circle, rgba(192,132,252,0.08) 0%, transparent 70%)' : 'radial-gradient(circle, rgba(147,51,234,0.08) 0%, transparent 70%)', borderRadius: '50%' }}></div>
        <div style={{ position: 'absolute', bottom: '-10%', left: '-10%', width: '800px', height: '800px', background: isDark ? 'radial-gradient(circle, rgba(52,211,153,0.08) 0%, transparent 70%)' : 'radial-gradient(circle, rgba(5,150,105,0.08) 0%, transparent 70%)', borderRadius: '50%' }}></div>
        
        <div style={{ zIndex: 10 }}>
          <div style={{ textAlign: 'center', marginBottom: '50px' }}>
            <span style={{ display: 'inline-block', background: isDark ? 'rgba(232,201,122,0.15)' : 'rgba(212,175,55,0.1)', border: isDark ? '1px solid rgba(232,201,122,0.4)' : '1px solid rgba(212,175,55,0.4)', color: isDark ? '#E8C97A' : '#D4AF37', padding: '12px 28px', borderRadius: '8px', fontSize: '28px', fontWeight: 700, letterSpacing: '0.1em' }}>
              第 {episode.episodeNumber} 回精華
            </span>
          </div>
          
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '64px', fontWeight: 900, color: isDark ? '#FFFFFF' : '#111111', lineHeight: 1.4, marginBottom: '60px', textAlign: 'center', padding: '0 40px' }}>
            {episode.title}
          </h1>
          
          <div style={{ background: isDark ? '#222' : '#FFFFFF', borderRadius: '24px', padding: '64px 56px', border: isDark ? '1px solid #333' : '1px solid #E5E7EB', boxShadow: isDark ? '0 20px 40px rgba(0,0,0,0.4)' : '0 20px 40px rgba(0,0,0,0.05)' }}>
            <ul style={{ listStyleType: 'none', padding: 0, margin: 0 }}>
              {(card.contentChunk || []).map((point: string, i: number) => (
                <li key={i} style={{ fontSize: `${SUM_LI_FS * ss}px`, color: isDark ? '#EBEBEB' : '#333333', lineHeight: SUM_LI_LH, marginBottom: i === (card.contentChunk || []).length - 1 ? 0 : `${SUM_LI_MARGIN * ss}px`, display: 'flex', gap: '24px' }}>
                  <span style={{ color: isDark ? '#C084FC' : '#9333EA', fontSize: `${36 * ss}px`, lineHeight: 1.4, flexShrink: 0 }}>✦</span>
                  <div>{point}</div>
                </li>
              ))}
            </ul>
          </div>
          
          <div style={{ textAlign: 'center', marginTop: '60px' }}>
            <p style={{ fontSize: '28px', color: isDark ? '#666' : '#9ca3af', letterSpacing: '0.05em', margin: 0 }}>
              「はるまとぺーじ」第 {episode.episodeNumber} 回
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Content Card
  const cardBg = isDark ? '#1a1a1a' : '#F9FAFB';
  const titleColor = isDark ? '#FFFFFF' : '#111111';
  const textColor = isDark ? '#DDDDDD' : '#333333';
  
  const contentIndex = card.no ?? index;
  const totalContent = card.total ?? Math.max(1, totalCards - 2);
  const s = card.scale ?? 1;

  return (
    <div className={`export-card ${isPreview ? 'absolute inset-0' : 'relative'} w-[1080px] h-[1920px] overflow-hidden box-border flex flex-col p-[72px_80px]`} style={{ background: cardBg, fontFamily: 'var(--font-card-export)' }}>
      
      <div className="whitespace-nowrap" style={{ position: 'absolute', top: '72px', right: '80px', fontSize: '28px', fontWeight: 300, color: '#aaa', letterSpacing: '0.05em' }}>
        {contentIndex} / {totalContent}
      </div>
      
      <div style={{ marginBottom: '72px' }}>
        {card.tag && (
          <div className="whitespace-nowrap inline-flex items-center" style={{ ...getTagStyle(isDark), borderRadius: '8px', padding: '14px 28px' }}>
            <span style={{ fontSize: '34px', fontWeight: 700, letterSpacing: '0.06em' }}>{card.tag}</span>
          </div>
        )}
      </div>

      <div style={CARD_STYLES.bigNumber(isDark)}>
        {String(contentIndex).padStart(2, '0')}
      </div>

      <div style={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', flexDirection: 'column' }}>
        <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '64px', fontWeight: 900, color: titleColor, lineHeight: 1.35, margin: '0 0 48px 0' }}>
          {card.displayTitle}
        </h2>
        <div style={{ width: '48px', height: '4px', background: isDark ? '#c084fc' : '#9333ea', borderRadius: '2px', marginBottom: '52px' }}></div>
        
        <div style={CARD_STYLES.contentBody(isDark)}>
          
          {card.segs ? (
            <>
              {card.meta && <p style={{ fontSize: '28px', lineHeight: 1.5, color: '#aaa', margin: '0 0 30px', letterSpacing: '0.03em' }}>{card.meta}</p>}
              {card.segs.map((seg, k, segs) => {
                const color = seg.speaker === HOST ? (isDark ? '#c084fc' : '#9333ea') : (isDark ? '#fbbf24' : '#d97706');
                // 名字標在每張第一段和換人的地方；個人回只有主持人，不標
                const showName = (k === 0 || segs[k - 1].speaker !== seg.speaker) && !(!episode.guest && seg.speaker === HOST);
                const name = showName && <span style={{ fontSize: `${NAME_FS}px`, fontWeight: 700, color, marginRight: `${NAME_GAP}px`, letterSpacing: '0.03em' }}>{shortName(seg.speaker)}</span>;
                const text = seg.text.split(/(\[[^\]]*\])/).map((part, j) => j % 2
                  ? <span key={j} style={{ color: isDark ? '#71717a' : '#a1a1aa', fontSize: '0.85em' }}>{part}</span>
                  : part);
                return seg.isQuote
                  ? <p key={k} style={{ fontSize: `${CQ_FS}px`, lineHeight: CQ_LH, color: titleColor, fontWeight: 700, margin: '6px 0 28px', paddingLeft: '24px', borderLeft: `6px solid ${color}` }}>{name}{text}</p>
                  : <p key={k} style={{ fontSize: `${C_FS}px`, lineHeight: C_LH, color: textColor, margin: `0 0 ${C_MARGIN}px` }}>{name}{text}</p>;
              })}
            </>
          ) : (
          <ReactMarkdown
            components={{
              p: ({node, ...props}) => {
                void node;
                return <p style={CARD_STYLES.paragraph(textColor, s)} {...props} />;
              },
              strong: ({node, ...props}) => {
                void node;
                // 標題已有顏色區分，900 在手機上太粗；用 500（layout.tsx 有載 Noto Sans TC 500）
                return <strong style={{ color: isDark ? '#4ade80' : '#9333ea', fontWeight: 500 }} {...props} />;
              },
              ul: ({node, ...props}) => {
                void node;
                // 每條開頭都有綠色粗體標題，不再加項目符號
                return <ul style={{ margin: '0 0 32px', padding: 0 }} {...props} />;
              },
              li: ({node, ...props}) => {
                void node;
                return <li style={{ fontSize: `${P_FS * s}px`, color: textColor, lineHeight: P_LH, marginBottom: '16px', listStyleType: 'none' }} {...props} />;
              },
            }}
          >
            {card.contentChunk?.join('\n\n') || ''}
          </ReactMarkdown>
          )}

        </div>
      </div>

      <div style={CARD_STYLES.footerDivider(isDark)}>
        <p className="whitespace-nowrap" style={CARD_STYLES.footer}>「はるまとぺーじ」第 {episode.episodeNumber} 回</p>
      </div>
    </div>
  );
};

/** startClip：從精華分頁按「查看圖卡」進來時，一開始就停在那段的第一張 */
export default function CardMode({ episode, view, startClip, onSeekSection }: { episode: EpisodeData, view: 'summary' | 'lossless' | 'clips', startClip?: number, onSeekSection?: (time: string) => void }) {
  const [currentIndex, setCurrentIndex] = useState(() =>
    view === 'clips' && startClip !== undefined
      ? Math.max(0, paginateClips(episode.clips, episode).findIndex(c => c.clip === startClip))
      : 0);
  const { resolvedTheme } = useTheme();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({ current: 0, total: 0 });
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullScale, setFullScale] = useState(1);
  const [isFullBleed, setIsFullBleed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hiddenContainerRef = useRef<HTMLDivElement>(null);
  
  // Touch swipe states
  const touchStartRef = useRef<number | null>(null);
  const touchEndRef = useRef<number | null>(null);

  const minSwipeDistance = 40; // Only requires a 40px swipe, very sensitive!

  const handleTouchStart = (e: React.TouchEvent) => {
    touchEndRef.current = null;
    touchStartRef.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndRef.current = e.targetTouches[0].clientX;
  };

  const handleTouchEndAction = () => {
    if (touchStartRef.current === null || touchEndRef.current === null) return;
    const distance = touchStartRef.current - touchEndRef.current;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;
    if (isLeftSwipe) {
      handleNext();
    } else if (isRightSwipe) {
      handlePrev();
    }
  };
  
  useEffect(() => {
    if (isFullscreen) {
      const updateFullScale = () => {
        // 手機（< sm）左右不留白；頂列按鈕底緣在 53px，讓出 56px（遮罩的 pt-14）、底部留 8px。
        // 桌機維持左右 32、上下共 88 的留白。
        const isPhone = window.innerWidth < 640;
        const paddingX = isPhone ? 0 : 32;
        const paddingY = isPhone ? 56 + 8 : 88;
        const availW = Math.max(200, window.innerWidth - paddingX);
        const availH = Math.max(300, window.innerHeight - paddingY);

        const scale = Math.min(availW / 1080, availH / 1920);
        setFullScale(scale);
        // 手機多半比 9:16 細長、寬度先頂到，這時貼齊兩側拿掉圓角（容差 2px，389.8 對 390 也算頂到）；
        // 高度先頂到（如 Safari 工具列展開）就留著圓角，免得兩側剩幾 px 細縫像跑版
        setIsFullBleed(isPhone && 1080 * scale > availW - 2);
      };
      updateFullScale();
      window.addEventListener('resize', updateFullScale);
      
      // Prevent scrolling on body when in fullscreen
      document.body.style.overflow = 'hidden';
      
      return () => {
        window.removeEventListener('resize', updateFullScale);
        document.body.style.overflow = '';
      };
    }
  }, [isFullscreen]);

  // Determine cards
  let cardsToRender: RenderableCard[] = [];
  
  if (view === 'clips') {
    cardsToRender = paginateClips(episode.clips, episode);
  } else if (view === 'summary') {
    cardsToRender = [
      { type: 'summary', contentChunk: episode.summary, scale: summaryScale(episode.summary, episode.title) }
    ];
  } else {
    const pCards = paginateCards(episode.cards);
    cardsToRender = [
      { type: 'cover' },
      ...pCards.map(c => ({ type: 'content' as const, ...c })),
      { type: 'ending' }
    ];
  }

  const handleNext = () => {
    if (currentIndex < cardsToRender.length - 1) setCurrentIndex(prev => prev + 1);
  };

  const handlePrev = () => {
    if (currentIndex > 0) setCurrentIndex(prev => prev - 1);
  };

  const downloadAllCards = async () => {
    if (!hiddenContainerRef.current) return;
    setIsDownloading(true);
    setDownloadProgress({ current: 0, total: 0 });
    try {
      const htmlToImage = await import('html-to-image');
      const JSZip = (await import('jszip')).default;
      const { saveAs } = await import('file-saver');

      const cardElements = hiddenContainerRef.current.querySelectorAll('.export-card');
      const total = cardElements.length;
      setDownloadProgress({ current: 0, total });
      const zip = new JSZip();
      const failedCards: number[] = [];
      
      for (let i = 0; i < cardElements.length; i++) {
        setDownloadProgress({ current: i + 1, total });
        try {
          const node = cardElements[i] as HTMLElement;
          const dataUrl = await htmlToImage.toPng(node, { 
            pixelRatio: 1,
            quality: 1.0,
            style: { transform: 'scale(1)', transformOrigin: 'top left' },
            cacheBust: true
          });
          const base64Data = dataUrl.split(',')[1];
          zip.file(`Card-${String(i+1).padStart(2, '0')}.png`, base64Data, {base64: true});
        } catch (cardErr) {
          console.error(`Failed to export card ${i + 1}:`, cardErr);
          failedCards.push(i + 1);
        }
      }
      
      if (Object.keys(zip.files).length === 0) {
        console.error('All cards failed to export');
        return;
      }
      
      const content = await zip.generateAsync({type: 'blob'});
      saveAs(content, `${episode.title}-Cards.zip`);
      
      if (failedCards.length > 0) {
        console.warn(`Cards ${failedCards.join(', ')} failed to export`);
      }
    } catch (err) {
      console.error('Export failed', err);
    } finally {
      setIsDownloading(false);
      setDownloadProgress({ current: 0, total: 0 });
    }
  };

  // Guard against an out-of-bounds index while the card collection changes.
  const currentCard = cardsToRender[currentIndex] || cardsToRender[0];
  const isDark = resolvedTheme === 'dark';

  const [isDownloadOpen, setIsDownloadOpen] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    
    // Fallback for older browsers
    if (typeof ResizeObserver === 'undefined') {
      const updateScale = () => {
        if (containerRef.current) {
          setScale(containerRef.current.offsetWidth / 1080);
        }
      };
      updateScale();
      window.addEventListener('resize', updateScale);
      return () => window.removeEventListener('resize', updateScale);
    }

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setScale(entry.contentRect.width / 1080);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex(prev => Math.min(prev + 1, cardsToRender.length - 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex(prev => Math.max(prev - 1, 0));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cardsToRender.length]);


  return (
    <>
      {/* Fullscreen Overlay */}
      <AnimatePresence>
        {isFullscreen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="nb-dark-surface fixed inset-0 z-[9999] bg-[var(--nb-cover-band-bg)]/95 flex flex-col justify-center items-center pt-14 sm:pt-0 overflow-hidden touch-none select-none"
            onClick={() => setIsFullscreen(false)}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEndAction}
          >
            {/* Top Navigation Bar */}
            <div
              className="absolute top-0 inset-x-0 h-16 z-[10000] flex items-center justify-between px-4 sm:px-6 pointer-events-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pointer-events-auto bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] text-[length:var(--fs-meta)] font-extrabold tabular-nums px-4 py-2 border-2 border-[var(--nb-cover-band-rule)]">
                {Math.min(currentIndex + 1, cardsToRender.length)} / {cardsToRender.length}
              </div>

              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="pointer-events-auto inline-flex size-11 items-center justify-center bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)] cursor-pointer active:translate-y-px"
                aria-label="關閉放大"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>

            {/* Desktop Navigation Arrows */}
            {currentIndex > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handlePrev(); }}
                className="hidden sm:inline-flex size-12 items-center justify-center absolute left-4 lg:left-8 top-1/2 -translate-y-1/2 z-[10000] bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)] cursor-pointer active:translate-y-px"
                aria-label="上一張"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
            )}
            {currentIndex < cardsToRender.length - 1 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleNext(); }}
                className="hidden sm:inline-flex size-12 items-center justify-center absolute right-4 lg:right-8 top-1/2 -translate-y-1/2 z-[10000] bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)] cursor-pointer active:translate-y-px"
                aria-label="下一張"
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            )}

            {/* Scaled Container for Fullscreen */}
            <div
              className={`relative overflow-hidden bg-zinc-950 shrink-0 ${isFullBleed ? '' : 'border-2 border-[var(--nb-cover-band-rule)]'}`}
              style={{
                width: `${Math.round(1080 * fullScale)}px`,
                height: `${Math.round(1920 * fullScale)}px`,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute inset-y-0 left-0 w-1/4 z-30 cursor-w-resize" onClick={(e) => { e.stopPropagation(); handlePrev(); }} />
              <div className="absolute inset-y-0 right-0 w-1/4 z-30 cursor-e-resize" onClick={(e) => { e.stopPropagation(); handleNext(); }} />

              <div
                className="absolute top-0 left-0 origin-top-left w-[1080px] h-[1920px]"
                style={{ transform: `scale(${fullScale})` }}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentIndex}
                    initial={{ opacity: 0, x: 60 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -60 }}
                    transition={{ duration: 0.18 }}
                    className="w-full h-full"
                  >
                    <ExportableCard card={currentCard} index={currentIndex} isPreview={true} episode={episode} isDark={isDark} totalCards={cardsToRender.length} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-auto flex flex-col items-center w-full max-w-[520px]">
        {/* 圖卡操作列：左為段落時間跳播、中為翻頁與張數、右為放大全螢幕 */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="sm:flex-1 flex justify-start">
            {onSeekSection && currentCard?.time && (
              <button
                type="button"
                onClick={() => onSeekSection(currentCard.time ?? '')}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] font-extrabold tabular-nums text-[length:var(--fs-meta)] whitespace-nowrap shrink-0 cursor-pointer active:translate-y-px"
                aria-label={`跳到逐字稿 ${currentCard.time} 並開始播放`}
              >
                <Play size={14} fill="currentColor" aria-hidden="true" className="shrink-0" />
                <span>{currentCard.time}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={handlePrev} disabled={currentIndex === 0} aria-label="上一張" className={PAGE_BTN}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <div className="inline-flex min-h-11 items-center justify-center px-3.5 bg-[var(--nb-tab)] text-[var(--nb-ink)] font-extrabold tabular-nums text-[length:var(--fs-meta)] whitespace-nowrap">
              {Math.min(currentIndex + 1, cardsToRender.length)} / {cardsToRender.length}
            </div>
            <button type="button" onClick={handleNext} disabled={currentIndex >= cardsToRender.length - 1} aria-label="下一張" className={PAGE_BTN}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="sm:flex-1 flex justify-end">
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] font-extrabold text-[length:var(--fs-meta)] whitespace-nowrap shrink-0 cursor-pointer active:translate-y-px"
              aria-label="放大全螢幕"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
              <span>放大</span>
            </button>
          </div>
        </div>

        {/* 筆記本圖卡外框：一張夾在紫色本子裡的紙 */}
        <div className="w-full bg-[var(--nb-cover)] p-3 sm:p-4 border-2 border-[var(--nb-ink)]">
          <div
            ref={containerRef}
            className="relative w-full aspect-[9/16] bg-zinc-950 border-2 border-[var(--nb-ink)] overflow-hidden flex items-center justify-center select-none"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEndAction}
          >
            <div className="absolute inset-y-0 left-0 w-1/6 z-50 cursor-w-resize" onClick={(e) => { e.stopPropagation(); handlePrev(); }} />
            <div className="absolute inset-y-0 right-0 w-1/6 z-50 cursor-e-resize" onClick={(e) => { e.stopPropagation(); handleNext(); }} />

            <div
              className="absolute top-0 left-0 origin-top-left w-[1080px] h-[1920px] transition-opacity duration-300"
              style={{ transform: `scale(${scale})`, opacity: scale > 0 ? 1 : 0 }}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentIndex}
                  initial={{ opacity: 0, x: 100 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -100 }}
                  transition={{ duration: 0.2 }}
                  className="w-full h-full"
                >
                  <ExportableCard card={currentCard} index={currentIndex} isPreview={true} episode={episode} isDark={isDark} totalCards={cardsToRender.length} />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* --- Hidden Container for Exporting All Cards --- */}
        <div
          ref={hiddenContainerRef}
          style={{ position: 'absolute', width: '1080px', visibility: 'hidden', overflow: 'hidden', height: 0, pointerEvents: 'none' }}
          aria-hidden="true"
        >
          {cardsToRender.map((card, i) => (
            <ExportableCard key={i} card={card} index={i} isPreview={false} episode={episode} isDark={isDark} totalCards={cardsToRender.length} />
          ))}
        </div>

        {/* Download Section (Collapsible) */}
        <div className="w-full mt-6 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper-alt)]">
          <button
            type="button"
            onClick={() => setIsDownloadOpen(!isDownloadOpen)}
            aria-expanded={isDownloadOpen}
            className="w-full min-h-12 flex justify-between items-center px-4 py-3 text-[var(--nb-ink)] cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <span className="inline-flex size-8 items-center justify-center bg-[var(--nb-lime)] text-[var(--nb-on-lime)]">
                <Download size={18} aria-hidden="true" />
              </span>
              <span className="font-extrabold text-[length:var(--fs-body)]">圖卡下載區</span>
            </span>
            <span className={`transform transition-transform ${isDownloadOpen ? 'rotate-180' : ''}`} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </button>

          {isDownloadOpen && (
            <div className="p-5 border-t-2 border-[var(--nb-rule)] bg-[var(--nb-paper)]">
              <p className="text-[var(--nb-sub)] text-[length:var(--fs-meta)] mb-4 leading-relaxed">
                將會把目前預覽的所有圖卡（共 {cardsToRender.length} 張）打包成單一 ZIP 壓縮檔下載。手機版若跳出提示請允許下載。
              </p>
              <button
                type="button"
                onClick={downloadAllCards}
                disabled={isDownloading}
                className="nb-btn nb-btn-lime w-full"
              >
                {isDownloading ? (
                  <>
                    <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>
                      {downloadProgress.total > 0 ? `轉換中 ${downloadProgress.current}/${downloadProgress.total}` : '準備中...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Download size={18} aria-hidden="true" />
                    <span>確認下載 {cardsToRender.length} 張圖卡 (ZIP)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
