import type { EpisodeCard } from './markdown';
import { toSeconds } from './clips';

export type SegmentKind = 'edge' | 'unit' | 'talk';

export interface SectionSegment {
  index: number;
  tag: string;
  title: string;
  /** 去掉『單元名』：前綴，適合窄書籤顯示 */
  shortTitle: string;
  time: string;
  startSec: number;
  durationSec: number;
  kind: SegmentKind;
}

export function segmentKindOf(tag: string): SegmentKind {
  if (tag === '單元') return 'unit';
  if (tag === '開場' || tag === '結尾') return 'edge';
  return 'talk';
}

export function formatTimeMMSS(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatMonthDay(dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return dateStr;
  return `${Number(m[2])} 月 ${Number(m[3])} 日`;
}

export function formatFullDate(dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return dateStr;
  return `${Number(m[1])} 年 ${Number(m[2])} 月 ${Number(m[3])} 日`;
}

export function formatDurationMinutes(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  return Math.max(1, Math.round(durationSec / 60));
}

export function computeEpisodeDurationSec(
  cards: readonly EpisodeCard[],
  transcript?: readonly { seconds: number }[],
): number {
  const lastTr = transcript?.length ? transcript[transcript.length - 1].seconds : 0;
  const lastCardSec = cards.reduce((max, c) => {
    if (!c.time) return max;
    const s = toSeconds(c.time);
    return Number.isFinite(s) && s > max ? s : max;
  }, 0);

  if (lastTr > 0) {
    return Math.max(Math.ceil(lastTr), lastCardSec + 60);
  }
  if (lastCardSec > 0) {
    return lastCardSec + 180;
  }
  return 2700;
}

/**
 * 從現有段落時間碼與總長度自動算出每張書籤的比例與分類。
 * 段落缺時間碼、段落很短或很多、甚至沒有段落時都不會產生 NaN 或負值。
 */
export function buildSectionSegments(
  cards: readonly EpisodeCard[],
  totalDurationSec: number,
): SectionSegment[] {
  if (!cards.length) return [];

  const safeTotal = Number.isFinite(totalDurationSec) && totalDurationSec > 0 ? totalDurationSec : cards.length * 180;

  // 先取出每段起始秒數；若缺時間碼則線性內插，避免全變成 0
  const starts = cards.map((card, i) => {
    if (card.time) {
      const s = toSeconds(card.time);
      if (Number.isFinite(s) && s >= 0) return s;
    }
    return Math.round((safeTotal / cards.length) * i);
  });

  const effectiveTotal = Math.max(safeTotal, (starts[starts.length - 1] ?? 0) + 60);

  return cards.map((card, i) => {
    const startSec = starts[i];
    const nextSec = i + 1 < starts.length ? starts[i + 1] : effectiveTotal;
    const durationSec = Math.max(20, nextSec - startSec);
    const shortTitle = card.title.replace(/^『[^』]+』：/, '').trim() || card.title;

    return {
      index: i,
      tag: card.tag,
      title: card.title,
      shortTitle,
      time: card.time || formatTimeMMSS(startSec),
      startSec,
      durationSec,
      kind: segmentKindOf(card.tag),
    };
  });
}
