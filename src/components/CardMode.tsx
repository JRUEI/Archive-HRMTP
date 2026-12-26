'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { EpisodeData, EpisodeCard, EpisodeClip } from '@/lib/markdown';
import { HOST, ClipLine, clipLines, clipLength, shortName } from '@/lib/clips';
import {
  buildSectionSegments,
  formatDurationMinutes,
  formatMonthDay,
  type SectionSegment,
} from '@/lib/notebook';
import { ChevronLeft, ChevronRight, Download, Play } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTheme } from 'next-themes';

interface PaginatedCard {
  tag: string;
  title: string;
  time?: string;
  content: string[];
  contentChunk: string[];
  displayTitle: string;
  scale: number;
  sectionIndex: number;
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
  /** 對應 episode.cards 的索引，供右緣比例書籤色條亮出目前所在段落 */
  sectionIndex?: number;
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
  segments: SectionSegment[];
}

type ParsedLine =
  | { kind: 'pair'; term: string; desc: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'para'; text: string };

// --- 段落條目解析（對齊 TextMode.tsx） ---
function parseSectionLine(line: string): ParsedLine {
  const m = line.match(/^\*\s*\*\*(.*?)\*\*[：:]?\s*(.*)$/);
  if (m) return { kind: 'pair', term: m[1], desc: m[2] };
  const b = line.match(/^\*\s*(.*)$/);
  if (b) return { kind: 'bullet', text: b[1] };
  return { kind: 'para', text: line };
}

// --- 方案 A「筆記本原頁延伸」1080×1920 版面常數 ---
// 以下常數必須跟 ExportableCard 的 inline style 一致，改版面時要一起改。
const CARD_W = 1080;
const CARD_H = 1920;
const FRAME_PAD = 28;                              // 外層封面邊框內距
const RAIL_W = 30;                                 // 右緣比例段落索引軌寬
const SHEET_BORDER = 2;                            // 紙頁邊線
const SHEET_W = CARD_W - FRAME_PAD * 2 - RAIL_W - SHEET_BORDER; // 992
const SHEET_INNER_H = CARD_H - FRAME_PAD * 2 - SHEET_BORDER * 2; // 1860

// 段落紀錄／精華卡紙面尺寸
const CONTENT_PAD_TOP = 42;
const CONTENT_PAD_BOTTOM = 38;
const CONTENT_PAD_X = 50;
const CONTENT_W = SHEET_W - CONTENT_PAD_X * 2;     // 892
const DT_W = 196;                                  // 左欄小標寬
const DL_GAP = 24;                                 // 左右欄間距
const DD_W = CONTENT_W - DT_W - DL_GAP;            // 672
const RUNHEAD_BLOCK = 86;                          // 頂部頁眉（徽章列 + 18px 內距 + 2px 框線 + 24px 下距）
const META_ROW_BLOCK = 60;                         // 時間碼＋分類標籤列（46 + 14）
const TITLE_FS = 50;
const TITLE_LH = 1.32;                             // 66px/行
const TITLE_CHROME = 58;                           // 深色色帶上下內距 18×2 + 下距 22（亮色更小，採較嚴格值）
const DL_TOP_BORDER = 3;                           // 亮色 <dl> 頂線
const FOOTER_BLOCK = 84;                           // 頁尾（24px 上距 + 2px 框線 + 38px 字 + 20px 緩衝）
const SAFETY = 28;                                 // 安全邊界

// 段落紀錄條目字級與間距
const P_FS = 36;
const P_LH = 1.68;
const ROW_PAD_Y = 20;                              // 每列上下內距（隨 scale 縮放）
const FALLBACK_PAD_Y = 18;                         // 無小標純文字／條列上下內距

// 精簡總結卡紙面尺寸
const SUM_PAD_TOP = 50;
const SUM_PAD_BOTTOM = 40;
const SUM_PAD_X = 54;
const SUM_W = SHEET_W - SUM_PAD_X * 2;             // 884
const SUM_TEXT_W = SUM_W - 62 - 20 - 8;            // 794（扣掉序號塊 62、間距 20、首條左綠條 6）
const SUM_H1_FS = 52;
const SUM_H1_LH = 1.34;
const SUM_META_BLOCK = 80;                         // 集數列 52 + 下距 28
const SUM_H1_CHROME = 80;                          // 深色標題色帶上下內距 24×2 + 下距 32
const SUM_LEAD_FS = 35;
const SUM_LEAD_LH = 1.62;
const SUM_LI_FS = 32;
const SUM_LI_LH = 1.68;
const SUM_ITEM_PAD_Y = 22;

// 精華卡對話字級與間距
const C_FS = 35;
const C_LH = 1.68;
const C_MARGIN = 20;
const CQ_FS = 39;
const CQ_LH = 1.62;
const CQ_INSET = 6 + 20 + 20;                      // 左飾條 6 + 左右內距 20×2
const CQ_CHROME = 14 * 2 + 8 + 26;                 // 上下內距 28 + 上下外距 34
const NAME_FS = 27;
const NAME_GAP = 16;

const PAGE_BTN =
  'inline-flex size-11 shrink-0 items-center justify-center border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';

const RICH_TOKEN_RE = /(書籤名「[^」]+」|\*\*[^*]+\*\*)/g;

// 不能放行首的字（標點禁則），放不下時連前一字一起換行。小假名與長音各瀏覽器規則不一，一律當成不能放行首
const NO_START = /[，。、：；！？」』）》〉】…‥・ー～〜ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u;
// 不能放行尾的字，後一字要跟著它
const NO_END = /[「『（《〈【]/u;

// 半形字寬（em）：針對 Chiron GoRound TC 圓體校準並保留保守餘裕，避免低估折行
function asciiWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += 0.34;
    else if (/[ijlftrI.,:;'!|()[\]/-]/.test(ch)) w += 0.46;
    else if (/[MWmw%@]/.test(ch)) w += 1.04;
    else if (/[A-Z]/.test(ch)) w += 0.8;
    else w += 0.68;
  }
  return w;
}

// 估算用文字：剝掉 ** 記號，書籤名額外加 1 全形字寬緩衝以吸收燕尾內外距
function measureText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/書籤名「([^」]+)」/g, '書籤名「$1」　');
}

// 逐字模擬折行：全形字 1 字寬，英數字與「——」整段不拆，禁則字黏在前一段，放不下就整段換行。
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
    if (space) { used = Math.min(max, used + w); continue; }
    if (used > 0 && used + w > max) { lines++; used = 0; }
    used += w;
    while (used > max) { lines++; used -= max; }
  }
  return lines;
}

// 單一條目實際佔高：雙欄 <dl> 取 max(左欄小標行數, 右欄內文行數)，無小標則走整欄降級估算
function blockHeight(item: string, scale = 1): number {
  const parsed = parseSectionLine(item);
  const fs = P_FS * scale;
  if (parsed.kind === 'pair') {
    // 深色模式左欄小標有 letter-spacing: 0.02em，實效欄寬略窄
    const dtLines = lineCount(parsed.term, DT_W / 1.04, fs);
    const ddLines = lineCount(measureText(parsed.desc), DD_W, fs);
    const padY = Math.round(ROW_PAD_Y * scale);
    return Math.max(dtLines, ddLines) * fs * P_LH + padY * 2 + 2;
  }
  const colW = parsed.kind === 'bullet' ? CONTENT_W - 44 : CONTENT_W;
  const padY = Math.round(FALLBACK_PAD_Y * scale);
  return lineCount(measureText(parsed.text), colW, fs) * fs * P_LH + padY * 2 + 2;
}

function bodyBudget(title: string): number {
  const titleLines = lineCount(title, CONTENT_W, TITLE_FS);
  return (
    SHEET_INNER_H -
    CONTENT_PAD_TOP -
    CONTENT_PAD_BOTTOM -
    RUNHEAD_BLOCK -
    META_ROW_BLOCK -
    titleLines * (TITLE_FS * TITLE_LH) -
    TITLE_CHROME -
    DL_TOP_BORDER -
    FOOTER_BLOCK -
    SAFETY
  );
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

function segHeight(seg: ClipLine): number {
  const fs = seg.isQuote ? CQ_FS : C_FS;
  const name = '　'.repeat(Math.ceil((shortName(seg.speaker).length * NAME_FS + NAME_GAP) / fs));
  const text = name + seg.text.replace(/\[([^\]]*)\]/g, '$1.');
  return seg.isQuote
    ? lineCount(text, CONTENT_W - CQ_INSET, fs) * fs * CQ_LH + CQ_CHROME
    : lineCount(text, CONTENT_W, fs) * fs * C_LH + C_MARGIN;
}

function packClip(lines: ClipLine[], cap: number): ClipLine[][] {
  const pages: ClipLine[][] = [[]];
  let used = 0;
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
    if (!lines.length) continue;
    const { chunks } = settle(clip.title, budget =>
      evenPack(cap => packClip(lines, cap), budget, Math.max(...lines.map(segHeight))));
    chunks.forEach((segs, i) => cards.push({
      type: 'content',
      tag: '精華',
      segs,
      clip: ci,
      time: clip.start,
      meta: `${clip.start}–${clip.end}　${clipLength(clip)}`,
      displayTitle: chunks.length > 1 ? `${clip.title} (${i + 1}/${chunks.length})` : clip.title,
    }));
  }
  return cards.map((card, i) => ({ ...card, no: i + 1, total: cards.length }));
}

function fitScale(heightAt: (s: number) => number, budget: number, min: number): number {
  let s = 1;
  while (s > min && heightAt(s) > budget) s -= 0.01;
  return Math.max(min, Number(s.toFixed(2)));
}

function chunkScale(chunk: string[], budget: number): number {
  return fitScale(s => chunk.reduce((a, i) => a + blockHeight(i, s), 0), budget, 0.7);
}

function summaryScale(points: string[], title: string): number {
  const titleLines = lineCount(title, SUM_W, SUM_H1_FS);
  const budget =
    SHEET_INNER_H -
    SUM_PAD_TOP -
    SUM_PAD_BOTTOM -
    SUM_META_BLOCK -
    titleLines * (SUM_H1_FS * SUM_H1_LH) -
    SUM_H1_CHROME -
    FOOTER_BLOCK -
    SAFETY;
  return fitScale(
    s =>
      points.reduce((acc, p, i) => {
        const fs = (i === 0 ? SUM_LEAD_FS : SUM_LI_FS) * s;
        const lh = i === 0 ? SUM_LEAD_LH : SUM_LI_LH;
        const padY = Math.round(SUM_ITEM_PAD_Y * s);
        const extra = i === 0 ? 8 : 2;
        return acc + lineCount(measureText(p), SUM_TEXT_W, fs) * fs * lh + padY * 2 + extra;
      }, 0),
    budget,
    0.6,
  );
}

function paginateCards(cards: EpisodeCard[]): PaginatedCard[] {
  const paginated: PaginatedCard[] = [];

  cards.forEach((card, sectionIndex) => {
    // 超過一點點（縮 10% 內放得下）就縮字級維持單張，避免為了幾十 px 拆出半空卡
    const wholeBudget = bodyBudget(card.title);
    const wholeHeight = (s: number) => card.content.reduce((a, i) => a + blockHeight(i, s), 0);
    const wholeScale = fitScale(wholeHeight, wholeBudget, 0.9);
    if (wholeHeight(wholeScale) <= wholeBudget) {
      paginated.push({ ...card, contentChunk: card.content, displayTitle: '', scale: wholeScale, sectionIndex });
      return;
    }
    const { chunks, budget } = settle(card.title, b => evenChunks(card.content, b));
    chunks.forEach(chunk => {
      paginated.push({ ...card, contentChunk: chunk, displayTitle: '', scale: chunkScale(chunk, budget), sectionIndex });
    });
  });

  // 同段拆多張時補上 (1/N) 標號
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

// --- 共用小元件：inline SVG 燕尾青蘋果綠書籤（html-to-image 跨瀏覽器 100% 穩妥） ---
function CardFishtailBookmark({ name, fontSize }: { name: string; fontSize?: number }) {
  const tailW = fontSize ? Math.max(12, Math.round(fontSize * 0.46)) : 16;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'stretch',
        verticalAlign: 'baseline',
        margin: '0 6px 0 8px',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          background: 'var(--nb-lime)',
          color: 'var(--nb-on-lime)',
          fontWeight: 800,
          lineHeight: 1.38,
          padding: '1px 10px 1px 12px',
        }}
      >
        {name}
      </span>
      <svg
        width={tailW}
        height="100%"
        viewBox="0 0 16 40"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          display: 'block',
          flexShrink: 0,
          width: `${tailW}px`,
          height: 'auto',
          alignSelf: 'stretch',
          color: 'var(--nb-lime)',
        }}
      >
        <polygon points="0,0 16,0 3,20 16,40 0,40" fill="currentColor" />
      </svg>
    </span>
  );
}

// --- 內文富文字：將 書籤名「X」 轉為青蘋果綠燕尾書籤，並支援 **粗體** ---
function renderCardRichText(text: string, fontSize?: number): React.ReactNode {
  if (!text) return null;
  const parts = text.split(RICH_TOKEN_RE);
  if (parts.length === 1) return text;

  return parts.map((part, i) => {
    const siori = part.match(/^書籤名「(.+)」$/);
    if (siori) {
      return (
        <React.Fragment key={i}>
          書籤名
          <CardFishtailBookmark name={siori[1]} fontSize={fontSize} />
        </React.Fragment>
      );
    }
    const bold = part.match(/^\*\*(.+)\*\*$/);
    if (bold) {
      return (
        <strong key={i} style={{ fontWeight: 800, color: 'var(--nb-ink)' }}>
          {bold[1]}
        </strong>
      );
    }
    return part;
  });
}

// --- 共用骨架：筆記本封面外框 + 直落紙頁 + 右緣 30px 比例段落索引色條 ---
function NotebookCardFrame({
  isPreview,
  segments,
  activeSectionIndex,
  sheetPadding,
  children,
}: {
  isPreview: boolean;
  segments: SectionSegment[];
  activeSectionIndex?: number;
  sheetPadding: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`export-card ${isPreview ? 'absolute inset-0' : 'relative'} w-[1080px] h-[1920px] overflow-hidden box-border flex`}
      style={{
        background: 'var(--nb-cover)',
        color: 'var(--nb-ink)',
        fontFamily: 'var(--font-notebook)',
        padding: `${FRAME_PAD}px`,
      }}
    >
      <div style={{ flex: 1, display: 'flex', minWidth: 0, minHeight: 0, position: 'relative' }}>
        <div
          data-card-sheet="true"
          style={{
            flex: 1,
            minWidth: 0,
            background: 'var(--nb-paper)',
            border: `${SHEET_BORDER}px solid var(--nb-card-sheet-border)`,
            borderRight: segments.length > 0 ? 0 : `${SHEET_BORDER}px solid var(--nb-card-sheet-border)`,
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            padding: sheetPadding,
          }}
        >
          {children}
        </div>

        {segments.length > 0 && (
          <div
            aria-hidden="true"
            style={{
              width: `${RAIL_W}px`,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--nb-cover)',
              paddingLeft: '4px',
            }}
          >
            {segments.map((seg, idx) => {
              const isActive = activeSectionIndex === seg.index;
              const baseBg =
                seg.kind === 'edge'
                  ? 'var(--nb-cover-band-bg)'
                  : seg.kind === 'unit'
                    ? 'var(--nb-lime)'
                    : 'var(--nb-tab)';
              const activeBg = seg.kind === 'talk' ? 'var(--nb-card-rail-active-bg)' : baseBg;
              return (
                <span
                  key={seg.index}
                  style={{
                    flex: `${seg.durationSec} 1 0`,
                    minHeight: '12px',
                    borderBottom: idx === segments.length - 1 ? '0' : '3px solid var(--nb-cover)',
                    position: 'relative',
                    background: isActive ? activeBg : baseBg,
                    boxShadow: isActive ? 'inset 7px 0 0 0 var(--nb-card-rail-active-bar)' : undefined,
                  }}
                >
                  {isActive && (
                    <span
                      style={{
                        position: 'absolute',
                        left: '-11px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        width: 0,
                        height: 0,
                        borderTop: '9px solid transparent',
                        borderBottom: '9px solid transparent',
                        borderRight: '11px solid var(--nb-card-rail-active-bar)',
                      }}
                    />
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function NotebookCardFooter({ rightLabel }: { rightLabel: string }) {
  return (
    <div
      data-card-footer="true"
      style={{
        marginTop: 'auto',
        borderTop: '2px solid var(--nb-rule)',
        paddingTop: '24px',
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: '20px',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: '14px',
          fontSize: '27px',
          fontWeight: 900,
          color: 'var(--nb-ink)',
          letterSpacing: '0.01em',
          whiteSpace: 'nowrap',
        }}
      >
        <span>はるまとぺーじ</span>
        <span style={{ fontSize: '23px', fontWeight: 700, color: 'var(--nb-sub)' }}>非官方紀錄站</span>
      </div>
      <div
        style={{
          fontSize: '24px',
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          color: 'var(--nb-sub)',
          letterSpacing: '0.03em',
          whiteSpace: 'nowrap',
        }}
      >
        {rightLabel}
      </div>
    </div>
  );
}

// --- 單張 1080×1920 匯出圖卡 ---
const ExportableCard = ({
  card,
  index,
  isPreview = false,
  episode,
  isDark,
  totalCards,
  segments,
}: ExportableCardProps) => {
  if (!card) return null;

  const epBadgeText = `第 ${episode.episodeNumber} 回`;
  const epDateText = formatMonthDay(episode.date);
  const epCastText = episode.guest ? `來賓 ${episode.guest}` : '一個人播出';
  const epShortCode = `EP.${String(episode.episodeNumber).padStart(2, '0')}`;

  // 1) 封面卡（段落紀錄首張）
  if (card.type === 'cover') {
    const totalContent = Math.max(1, totalCards - 2);
    const durationMin = formatDurationMinutes(episode.durationSec);
    const leadSummary = episode.summary[0] || '';

    return (
      <NotebookCardFrame isPreview={isPreview} segments={segments} sheetPadding="58px 56px 42px">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '40px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '18px',
              fontSize: '28px',
              fontWeight: 800,
              color: 'var(--nb-ink)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                background: 'var(--nb-lime)',
                color: 'var(--nb-on-lime)',
                fontSize: '32px',
                fontWeight: 900,
                padding: '8px 22px',
                lineHeight: 1.25,
                whiteSpace: 'nowrap',
              }}
            >
              {epBadgeText}
            </span>
            <span>{epDateText}</span>
            <span style={{ color: 'var(--nb-sub)' }}>・</span>
            <span>{epCastText}</span>
          </div>
          <span
            style={{
              fontSize: '25px',
              fontWeight: 800,
              color: 'var(--nb-sub)',
              letterSpacing: '0.08em',
              padding: '6px 16px',
              border: '2px solid var(--nb-rule)',
              whiteSpace: 'nowrap',
            }}
          >
            段落紀錄
          </span>
        </div>

        <div style={{ marginTop: 'auto', marginBottom: 'auto' }}>
          <div
            style={{
              fontSize: '24px',
              fontWeight: 800,
              color: 'var(--nb-sub)',
              letterSpacing: '0.1em',
              marginBottom: '26px',
            }}
          >
            はるまとぺーじ　EPISODE ARCHIVE
          </div>

          <h1
            style={{
              fontSize: '64px',
              fontWeight: 900,
              lineHeight: 1.32,
              letterSpacing: '-0.01em',
              margin: isDark ? '0 -56px 44px' : '0 0 40px',
              padding: isDark ? '34px 56px 34px 44px' : '0 0 32px',
              background: isDark ? 'var(--nb-sec-title-bg)' : 'transparent',
              color: isDark ? 'var(--nb-sec-title-fg)' : 'var(--nb-ink)',
              borderLeft: isDark ? '12px solid var(--color-brand-purple)' : '0',
              borderBottom: isDark ? '0' : '5px solid var(--nb-ink)',
            }}
          >
            {episode.title}
          </h1>

          {episode.guest && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '36px', fontSize: '30px', fontWeight: 800, color: 'var(--nb-sub)' }}>
              <span>本回來賓</span>
              <CardFishtailBookmark name={episode.guest} fontSize={32} />
            </div>
          )}

          {leadSummary && (
            <div
              style={{
                background: 'var(--nb-paper-alt)',
                borderLeft: '6px solid var(--nb-lime)',
                padding: '28px 30px',
                marginBottom: '40px',
                fontSize: '31px',
                fontWeight: 600,
                letterSpacing: isDark ? '0.01em' : 'normal',
                lineHeight: 1.7,
                color: 'var(--nb-dl-dd)',
              }}
            >
              {renderCardRichText(leadSummary, 31)}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '16px 28px',
              paddingTop: '24px',
              borderTop: '2px solid var(--nb-rule)',
              fontSize: '26px',
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--nb-sub)',
            }}
          >
            <span>全 {episode.cards.length} 段主題</span>
            <span>／</span>
            <span>共 {totalContent} 張內容卡</span>
            {durationMin > 0 && (
              <>
                <span>／</span>
                <span>約 {durationMin} 分鐘</span>
              </>
            )}
          </div>
        </div>

        <NotebookCardFooter rightLabel={`${epShortCode}　封面`} />
      </NotebookCardFrame>
    );
  }

  // 2) 封底卡（段落紀錄末張）
  if (card.type === 'ending') {
    return (
      <NotebookCardFrame isPreview={isPreview} segments={segments} sheetPadding="58px 56px 42px">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: '20px',
            borderBottom: '2px solid var(--nb-rule)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span
              style={{
                display: 'inline-block',
                background: 'var(--nb-lime)',
                color: 'var(--nb-on-lime)',
                fontSize: '24px',
                fontWeight: 900,
                padding: '5px 14px',
                lineHeight: 1.25,
              }}
            >
              {epBadgeText}
            </span>
            <span style={{ fontSize: '25px', fontWeight: 800, color: 'var(--nb-sub)' }}>段落紀錄</span>
          </div>
          <span
            style={{
              fontSize: '25px',
              fontWeight: 900,
              letterSpacing: '0.14em',
              color: 'var(--nb-sub)',
            }}
          >
            END
          </span>
        </div>

        <div style={{ marginTop: 'auto', marginBottom: 'auto' }}>
          <div
            style={{
              background: 'var(--nb-paper-alt)',
              border: '2px solid var(--nb-rule)',
              borderLeft: '10px solid var(--nb-lime)',
              padding: '56px 52px',
            }}
          >
            <div style={{ marginBottom: '28px' }}>
              <span
                style={{
                  display: 'inline-block',
                  background: 'var(--nb-lime)',
                  color: 'var(--nb-on-lime)',
                  fontSize: '26px',
                  fontWeight: 900,
                  padding: '6px 18px',
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '0.06em',
                }}
              >
                {epShortCode}　完讀
              </span>
            </div>

            <h2
              style={{
                fontSize: '42px',
                fontWeight: 900,
                lineHeight: 1.4,
                color: 'var(--nb-ink)',
                margin: '0 0 24px',
              }}
            >
              {episode.title}
            </h2>

            <p
              style={{
                fontSize: '32px',
                fontWeight: isDark ? 600 : 500,
                letterSpacing: isDark ? '0.01em' : 'normal',
                lineHeight: 1.72,
                color: 'var(--nb-dl-dd)',
                margin: '0 0 36px',
              }}
            >
              第 {episode.episodeNumber} 回全 {episode.cards.length} 段節目紀錄到此結束。
            </p>

            <div
              style={{
                paddingTop: '24px',
                borderTop: '2px solid var(--nb-rule)',
                fontSize: '26px',
                fontWeight: 700,
                color: 'var(--nb-sub)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {epDateText}　・　{epCastText}
            </div>
          </div>
        </div>

        <NotebookCardFooter rightLabel={`${epShortCode}　封底`} />
      </NotebookCardFrame>
    );
  }

  // 3) 精簡總結卡（獨立海報首卡）
  if (card.type === 'summary') {
    const ss = card.scale ?? 1;
    const points = card.contentChunk || [];
    const itemPadY = Math.round(SUM_ITEM_PAD_Y * ss);

    return (
      <NotebookCardFrame
        isPreview={isPreview}
        segments={segments}
        sheetPadding={`${SUM_PAD_TOP}px ${SUM_PAD_X}px ${SUM_PAD_BOTTOM}px`}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '28px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '18px',
              fontSize: '28px',
              fontWeight: 800,
              color: 'var(--nb-ink)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                background: 'var(--nb-lime)',
                color: 'var(--nb-on-lime)',
                fontSize: '30px',
                fontWeight: 900,
                padding: '7px 20px',
                lineHeight: 1.25,
                whiteSpace: 'nowrap',
              }}
            >
              {epBadgeText}
            </span>
            <span>{epDateText}</span>
            <span style={{ color: 'var(--nb-sub)', fontWeight: 700 }}>・</span>
            <span>{epCastText}</span>
          </div>
          <span
            style={{
              fontSize: '25px',
              fontWeight: 800,
              color: 'var(--nb-sub)',
              letterSpacing: '0.08em',
              padding: '6px 14px',
              border: '2px solid var(--nb-rule)',
              whiteSpace: 'nowrap',
            }}
          >
            精簡總結
          </span>
        </div>

        <h1
          style={{
            fontSize: `${SUM_H1_FS}px`,
            fontWeight: 900,
            lineHeight: SUM_H1_LH,
            letterSpacing: '-0.01em',
            margin: isDark ? `0 -${SUM_PAD_X}px 32px` : '0 0 28px',
            padding: isDark ? `24px ${SUM_PAD_X}px 24px ${SUM_PAD_X - 10}px` : '0 0 24px',
            background: isDark ? 'var(--nb-sec-title-bg)' : 'transparent',
            color: isDark ? 'var(--nb-sec-title-fg)' : 'var(--nb-ink)',
            borderLeft: isDark ? '10px solid var(--color-brand-purple)' : '0',
            borderBottom: isDark ? '0' : '4px solid var(--nb-ink)',
            flexShrink: 0,
          }}
        >
          {episode.title}
        </h1>

        <ol
          data-card-body="summary"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {points.map((point, i) => {
            const isLead = i === 0;
            const fs = (isLead ? SUM_LEAD_FS : SUM_LI_FS) * ss;
            const lh = isLead ? SUM_LEAD_LH : SUM_LI_LH;
            return (
              <li
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '62px minmax(0, 1fr)',
                  gap: '20px',
                  alignItems: 'start',
                  fontSize: `${fs}px`,
                  fontWeight: isLead ? 700 : isDark ? 600 : 500,
                  letterSpacing: !isLead && isDark ? '0.01em' : 'normal',
                  lineHeight: lh,
                  color: isLead ? 'var(--nb-ink)' : 'var(--nb-dl-dd)',
                  background: isLead ? 'var(--nb-paper-alt)' : 'transparent',
                  borderLeft: isLead ? '6px solid var(--nb-lime)' : '0',
                  borderTop: isLead ? '0' : '2px solid var(--nb-rule)',
                  margin: isLead ? '0 -20px 8px' : '0',
                  padding: isLead ? `${itemPadY}px 20px` : `${itemPadY}px 0`,
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '54px',
                    height: `${Math.round(44 * Math.max(0.85, ss))}px`,
                    marginTop: '6px',
                    background: isLead ? 'var(--nb-lime)' : 'var(--nb-card-num-bg)',
                    color: isLead ? 'var(--nb-on-lime)' : 'var(--nb-card-num-fg)',
                    fontSize: `${Math.round(25 * Math.max(0.85, ss))}px`,
                    fontWeight: 900,
                    fontVariantNumeric: 'tabular-nums',
                    letterSpacing: '0.02em',
                  }}
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  {renderCardRichText(point, fs)}
                </div>
              </li>
            );
          })}
        </ol>

        <NotebookCardFooter rightLabel={`${epShortCode}　精簡總結`} />
      </NotebookCardFrame>
    );
  }

  // 4) 段落紀錄內容卡 & 精華卡
  const contentIndex = card.no ?? index;
  const totalContent = card.total ?? Math.max(1, totalCards - 2);
  const s = card.scale ?? 1;
  const isClips = Boolean(card.segs);
  const isUnitTag = card.tag === '單元';

  const parsedLines = (card.contentChunk || []).map(parseSectionLine);

  // 將連續 pair 群組成同一個 <dl>，無小標條目依原順序降級顯示
  const groupedBlocks: Array<
    | { kind: 'dl'; rows: Array<{ term: string; desc: string }> }
    | { kind: 'bullet' | 'para'; text: string }
  > = [];
  for (const item of parsedLines) {
    if (item.kind === 'pair') {
      const last = groupedBlocks[groupedBlocks.length - 1];
      if (last && last.kind === 'dl') last.rows.push({ term: item.term, desc: item.desc });
      else groupedBlocks.push({ kind: 'dl', rows: [{ term: item.term, desc: item.desc }] });
    } else {
      groupedBlocks.push(item);
    }
  }

  const rowFs = P_FS * s;
  const rowPadY = Math.round(ROW_PAD_Y * s);
  const fallbackPadY = Math.round(FALLBACK_PAD_Y * s);

  return (
    <NotebookCardFrame
      isPreview={isPreview}
      segments={segments}
      activeSectionIndex={card.sectionIndex}
      sheetPadding={`${CONTENT_PAD_TOP}px ${CONTENT_PAD_X}px ${CONTENT_PAD_BOTTOM}px`}
    >
      {/* 頁眉 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          paddingBottom: '18px',
          marginBottom: '24px',
          borderBottom: '2px solid var(--nb-rule)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <span
            style={{
              display: 'inline-block',
              background: 'var(--nb-lime)',
              color: 'var(--nb-on-lime)',
              fontSize: '24px',
              fontWeight: 900,
              padding: '5px 14px',
              lineHeight: 1.25,
              whiteSpace: 'nowrap',
            }}
          >
            {epBadgeText}
          </span>
          <span style={{ fontSize: '25px', fontWeight: 800, color: 'var(--nb-sub)' }}>
            {isClips ? '精華片段' : '段落紀錄'}
          </span>
        </div>
        <span
          style={{
            fontSize: '26px',
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--nb-sub)',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
          }}
        >
          {String(contentIndex).padStart(2, '0')} / {String(totalContent).padStart(2, '0')}
        </span>
      </div>

      {/* 時間碼（青蘋果綠底線）＋分類標籤 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '18px',
          marginBottom: '14px',
          flexShrink: 0,
          minHeight: '46px',
        }}
      >
        {(card.meta || card.time) && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '29px',
              fontWeight: 900,
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--nb-ink)',
              lineHeight: 1.25,
              borderBottom: '6px solid var(--nb-lime)',
              paddingBottom: '2px',
              whiteSpace: 'nowrap',
            }}
          >
            <svg width="13" height="16" viewBox="0 0 13 16" aria-hidden="true" style={{ display: 'block', flexShrink: 0, color: 'var(--nb-ink)' }}>
              <polygon points="0,0 13,8 0,16" fill="currentColor" />
            </svg>
            <span>{card.meta || card.time}</span>
          </span>
        )}
        {card.tag && (
          <span
            style={{
              fontSize: '24px',
              fontWeight: 800,
              color: isUnitTag ? 'var(--nb-on-lime)' : 'var(--nb-sub)',
              background: isUnitTag ? 'var(--nb-lime)' : 'var(--nb-paper-tint)',
              padding: '4px 16px',
              whiteSpace: 'nowrap',
            }}
          >
            {card.tag}
          </span>
        )}
      </div>

      {/* 段落標題（深色為 #3a2f66 色帶 + 左側 6px #B39DDB；亮色為純淨白紙深墨紫） */}
      <h2
        style={{
          fontSize: `${TITLE_FS}px`,
          fontWeight: 900,
          lineHeight: TITLE_LH,
          margin: isDark ? `0 -${CONTENT_PAD_X}px 22px` : '0 0 18px',
          padding: isDark ? `18px ${CONTENT_PAD_X}px 18px ${CONTENT_PAD_X - 6}px` : '0',
          background: isDark ? 'var(--nb-sec-title-bg)' : 'transparent',
          color: isDark ? 'var(--nb-sec-title-fg)' : 'var(--nb-ink)',
          borderLeft: isDark ? '6px solid var(--color-brand-purple)' : '0',
          flexShrink: 0,
        }}
      >
        {card.displayTitle}
      </h2>

      {/* 主體內容區 */}
      <div data-card-body="content" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {card.segs ? (
          <div>
            {card.segs.map((seg, k, segs) => {
              const isHost = seg.speaker === HOST;
              const accentColor = isHost ? 'var(--nb-accent-text)' : 'var(--nb-guest-text)';
              const quoteBarColor = isHost ? 'var(--nb-lime)' : 'var(--nb-guest-text)';
              const showName = (k === 0 || segs[k - 1].speaker !== seg.speaker) && !(!episode.guest && isHost);
              const nameEl = showName && (
                <span
                  style={{
                    fontSize: `${NAME_FS}px`,
                    fontWeight: 800,
                    color: accentColor,
                    marginRight: `${NAME_GAP}px`,
                    letterSpacing: '0.03em',
                  }}
                >
                  {shortName(seg.speaker)}
                </span>
              );
              const textParts = seg.text.split(/(\[[^\]]*\])/).map((part, j) =>
                j % 2 ? (
                  <span key={j} style={{ color: 'var(--nb-sub)', fontSize: '0.85em' }}>
                    {part}
                  </span>
                ) : (
                  part
                ),
              );

              return seg.isQuote ? (
                <p
                  key={k}
                  style={{
                    fontSize: `${CQ_FS}px`,
                    lineHeight: CQ_LH,
                    color: 'var(--nb-ink)',
                    fontWeight: 800,
                    background: 'var(--nb-paper-alt)',
                    borderLeft: `6px solid ${quoteBarColor}`,
                    padding: '14px 20px',
                    margin: '8px 0 26px',
                  }}
                >
                  {nameEl}
                  {textParts}
                </p>
              ) : (
                <p
                  key={k}
                  style={{
                    fontSize: `${C_FS}px`,
                    lineHeight: C_LH,
                    color: 'var(--nb-dl-dd)',
                    fontWeight: isDark ? 600 : 500,
                    letterSpacing: isDark ? '0.01em' : 'normal',
                    margin: `0 0 ${C_MARGIN}px`,
                  }}
                >
                  {nameEl}
                  {textParts}
                </p>
              );
            })}
          </div>
        ) : (
          groupedBlocks.map((block, bIdx) => {
            if (block.kind === 'dl') {
              return (
                <dl
                  key={bIdx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `${DT_W}px minmax(0, 1fr)`,
                    columnGap: `${DL_GAP}px`,
                    margin: 0,
                    borderTop: bIdx === 0 && !isDark ? `${DL_TOP_BORDER}px solid var(--nb-rule)` : '0',
                  }}
                >
                  {block.rows.map((row, rIdx) => (
                    <React.Fragment key={rIdx}>
                      <dt
                        style={{
                          margin: 0,
                          padding: `${rowPadY}px 0`,
                          borderBottom: '2px solid var(--nb-rule)',
                          fontSize: `${rowFs}px`,
                          lineHeight: P_LH,
                          color: 'var(--nb-dl-dt)',
                          fontWeight: isDark ? 700 : 800,
                          letterSpacing: isDark ? '0.02em' : 'normal',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {row.term}
                      </dt>
                      <dd
                        style={{
                          margin: 0,
                          padding: `${rowPadY}px 0`,
                          borderBottom: '2px solid var(--nb-rule)',
                          fontSize: `${rowFs}px`,
                          lineHeight: P_LH,
                          color: 'var(--nb-dl-dd)',
                          fontWeight: isDark ? 600 : 500,
                          letterSpacing: isDark ? '0.01em' : 'normal',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {renderCardRichText(row.desc, rowFs)}
                      </dd>
                    </React.Fragment>
                  ))}
                </dl>
              );
            }
            return (
              <p
                key={bIdx}
                style={{
                  margin: 0,
                  padding: block.kind === 'bullet' ? `${fallbackPadY}px 0 ${fallbackPadY}px 44px` : `${fallbackPadY}px 0`,
                  borderBottom: '2px solid var(--nb-rule)',
                  fontSize: `${rowFs}px`,
                  lineHeight: P_LH,
                  color: 'var(--nb-dl-dd)',
                  fontWeight: isDark ? 600 : 500,
                  letterSpacing: isDark ? '0.01em' : 'normal',
                  position: 'relative',
                }}
              >
                {block.kind === 'bullet' && (
                  <span style={{ position: 'absolute', left: 0, fontWeight: 900, color: 'var(--nb-dl-dt)' }}>・</span>
                )}
                {renderCardRichText(block.text, rowFs)}
              </p>
            );
          })
        )}
      </div>

      <NotebookCardFooter
        rightLabel={`${epShortCode}　${card.time || (isClips ? '精華' : `${contentIndex}/${totalContent}`)}`}
      />
    </NotebookCardFrame>
  );
};

/** startClip：從精華分頁按「查看圖卡」進來時，一開始就停在那段的第一張 */
export default function CardMode({
  episode,
  view,
  startClip,
  onSeekSection,
}: {
  episode: EpisodeData;
  view: 'summary' | 'lossless' | 'clips';
  startClip?: number;
  onSeekSection?: (time: string) => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(() =>
    view === 'clips' && startClip !== undefined
      ? Math.max(0, paginateClips(episode.clips, episode).findIndex(c => c.clip === startClip))
      : 0,
  );
  const { resolvedTheme } = useTheme();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({ current: 0, total: 0 });
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullScale, setFullScale] = useState(1);
  const [isFullBleed, setIsFullBleed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const hiddenContainerRef = useRef<HTMLDivElement>(null);

  const segments = useMemo(
    () => buildSectionSegments(episode.cards, episode.durationSec),
    [episode.cards, episode.durationSec],
  );

  // Touch swipe states
  const touchStartRef = useRef<number | null>(null);
  const touchEndRef = useRef<number | null>(null);
  const minSwipeDistance = 40;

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
    if (distance > minSwipeDistance) handleNext();
    else if (distance < -minSwipeDistance) handlePrev();
  };

  useEffect(() => {
    if (isFullscreen) {
      const updateFullScale = () => {
        const isPhone = window.innerWidth < 640;
        const paddingX = isPhone ? 0 : 32;
        const paddingY = isPhone ? 56 + 8 : 88;
        const availW = Math.max(200, window.innerWidth - paddingX);
        const availH = Math.max(300, window.innerHeight - paddingY);

        const nextScale = Math.min(availW / CARD_W, availH / CARD_H);
        setFullScale(nextScale);
        setIsFullBleed(isPhone && CARD_W * nextScale > availW - 2);
      };
      updateFullScale();
      window.addEventListener('resize', updateFullScale);
      document.body.style.overflow = 'hidden';

      return () => {
        window.removeEventListener('resize', updateFullScale);
        document.body.style.overflow = '';
      };
    }
  }, [isFullscreen]);

  // Determine cards
  const cardsToRender: RenderableCard[] = useMemo(() => {
    if (view === 'clips') {
      return paginateClips(episode.clips, episode);
    }
    if (view === 'summary') {
      return [
        { type: 'summary', contentChunk: episode.summary, scale: summaryScale(episode.summary, episode.title) },
      ];
    }
    const pCards = paginateCards(episode.cards);
    return [
      { type: 'cover' },
      ...pCards.map(c => ({ type: 'content' as const, ...c })),
      { type: 'ending' },
    ];
  }, [view, episode]);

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
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      const htmlToImage = await import('html-to-image');
      const JSZip = (await import('jszip')).default;
      const { saveAs } = await import('file-saver');

      const cardElements = hiddenContainerRef.current.querySelectorAll('.export-card');
      const total = cardElements.length;
      setDownloadProgress({ current: 0, total });
      const zip = new JSZip();
      const failedCards: number[] = [];

      // 預先收集一次字型 CSS，避免 15+ 張圖卡重複下載並轉碼 Google Fonts 子集
      let fontEmbedCSS: string | undefined;
      if (cardElements.length > 0) {
        try {
          fontEmbedCSS = await htmlToImage.getFontEmbedCSS(cardElements[0] as HTMLElement);
        } catch (fontErr) {
          console.warn('Could not pre-embed font CSS, falling back per card:', fontErr);
        }
      }

      for (let i = 0; i < cardElements.length; i++) {
        setDownloadProgress({ current: i + 1, total });
        try {
          const node = cardElements[i] as HTMLElement;
          const dataUrl = await htmlToImage.toPng(node, {
            pixelRatio: 1,
            quality: 1.0,
            fontEmbedCSS,
            style: { transform: 'scale(1)', transformOrigin: 'top left' },
          });
          const base64Data = dataUrl.split(',')[1];
          zip.file(`Card-${String(i + 1).padStart(2, '0')}.png`, base64Data, { base64: true });
        } catch (cardErr) {
          console.error(`Failed to export card ${i + 1}:`, cardErr);
          failedCards.push(i + 1);
        }
      }

      if (Object.keys(zip.files).length === 0) {
        console.error('All cards failed to export');
        return;
      }

      const content = await zip.generateAsync({ type: 'blob' });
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

  const currentCard = cardsToRender[currentIndex] || cardsToRender[0];
  const isDark = resolvedTheme !== 'light';
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    if (typeof ResizeObserver === 'undefined') {
      const updateScale = () => {
        if (containerRef.current) {
          setScale(containerRef.current.offsetWidth / CARD_W);
        }
      };
      updateScale();
      window.addEventListener('resize', updateScale);
      return () => window.removeEventListener('resize', updateScale);
    }

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setScale(entry.contentRect.width / CARD_W);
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
              onClick={e => e.stopPropagation()}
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
                onClick={e => { e.stopPropagation(); handlePrev(); }}
                className="hidden sm:inline-flex size-12 items-center justify-center absolute left-4 lg:left-8 top-1/2 -translate-y-1/2 z-[10000] bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)] cursor-pointer active:translate-y-px"
                aria-label="上一張"
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
            )}
            {currentIndex < cardsToRender.length - 1 && (
              <button
                type="button"
                onClick={e => { e.stopPropagation(); handleNext(); }}
                className="hidden sm:inline-flex size-12 items-center justify-center absolute right-4 lg:right-8 top-1/2 -translate-y-1/2 z-[10000] bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)] cursor-pointer active:translate-y-px"
                aria-label="下一張"
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            )}

            {/* Scaled Container for Fullscreen */}
            <div
              className={`relative overflow-hidden bg-[var(--nb-cover)] shrink-0 ${isFullBleed ? '' : 'border-2 border-[var(--nb-cover-band-rule)]'}`}
              style={{
                width: `${Math.round(CARD_W * fullScale)}px`,
                height: `${Math.round(CARD_H * fullScale)}px`,
              }}
              onClick={e => e.stopPropagation()}
            >
              <div className="absolute inset-y-0 left-0 w-1/4 z-30 cursor-w-resize" onClick={e => { e.stopPropagation(); handlePrev(); }} />
              <div className="absolute inset-y-0 right-0 w-1/4 z-30 cursor-e-resize" onClick={e => { e.stopPropagation(); handleNext(); }} />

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
                    <ExportableCard
                      card={currentCard}
                      index={currentIndex}
                      isPreview={true}
                      episode={episode}
                      isDark={isDark}
                      totalCards={cardsToRender.length}
                      segments={segments}
                    />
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
            className="relative w-full aspect-[9/16] bg-[var(--nb-cover)] border-2 border-[var(--nb-ink)] overflow-hidden flex items-center justify-center select-none"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEndAction}
          >
            <div className="absolute inset-y-0 left-0 w-1/6 z-50 cursor-w-resize" onClick={e => { e.stopPropagation(); handlePrev(); }} />
            <div className="absolute inset-y-0 right-0 w-1/6 z-50 cursor-e-resize" onClick={e => { e.stopPropagation(); handleNext(); }} />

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
                  <ExportableCard
                    card={currentCard}
                    index={currentIndex}
                    isPreview={true}
                    episode={episode}
                    isDark={isDark}
                    totalCards={cardsToRender.length}
                    segments={segments}
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* --- Hidden Container for Exporting All Cards (用 0×0 overflow:hidden 藏起來，不設 visibility:hidden 免得 html-to-image 匯出全空白) --- */}
        <div
          style={{ position: 'fixed', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: -1 }}
        >
          <div ref={hiddenContainerRef} style={{ width: '1080px' }} aria-hidden="true">
            {cardsToRender.map((card, i) => (
              <ExportableCard
                key={i}
                card={card}
                index={i}
                isPreview={false}
                episode={episode}
                isDark={isDark}
                totalCards={cardsToRender.length}
                segments={segments}
              />
            ))}
          </div>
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
