'use client';

import { useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';
import type { SectionSegment } from '@/lib/notebook';

const KIND_CLASS: Record<SectionSegment['kind'], string> = {
  edge: 'nb-idx-edge',
  unit: 'nb-idx-unit',
  talk: 'nb-idx-talk',
};

/**
 * 右緣段落書籤軌（桌面版為 256px 互動索引貼，手機／平板版為 26px 比例色條裝飾；
 * 手機／平板互動跳轉由 MobileSectionIndex 提供 44px 以上觸控項目）。
 */
export function SectionIndexRail({
  segments,
  episodeId,
  sticky = false,
  activeIndex,
  onSelect,
}: {
  segments: SectionSegment[];
  episodeId: string;
  sticky?: boolean;
  activeIndex?: number;
  onSelect?: (segment: SectionSegment) => void;
}) {
  if (!segments.length) return null;

  const railHeight = Math.max(720, segments.length * 48);

  const renderDesktopItems = () =>
    segments.map((seg) => {
      const isActive = activeIndex === seg.index;
      const cls = `nb-idx-item ${KIND_CLASS[seg.kind]}${isActive ? ' nb-idx-current' : ''}`;
      const itemStyle = { '--d': seg.durationSec } as CSSProperties;
      const content = (
        <>
          <time className="nb-idx-time">{seg.time}</time>
          <span className="nb-idx-title">{seg.shortTitle}</span>
        </>
      );

      if (onSelect) {
        return (
          <button
            key={seg.index}
            type="button"
            className={cls}
            style={itemStyle}
            aria-label={`跳至段落 ${seg.time} ${seg.title}`}
            aria-current={isActive ? 'location' : undefined}
            onClick={() => onSelect(seg)}
          >
            {content}
          </button>
        );
      }

      return (
        <a
          key={seg.index}
          href={`episodes/${episodeId}/?view=lossless#s-${seg.index}`}
          className={cls}
          style={itemStyle}
          aria-label={`閱讀第 ${seg.index + 1} 段 ${seg.time} ${seg.title}`}
        >
          {content}
        </a>
      );
    });

  return (
    <div className={sticky ? 'nb-rail nb-rail-sticky' : 'nb-rail'} style={{ '--rail-h': `${railHeight}px` } as CSSProperties}>
      {/* 桌面版：完整互動書籤（時間＋標題，鍵盤可操作） */}
      <nav className="nb-idx nb-idx-desktop" aria-label="照時間排的段落書籤">
        {renderDesktopItems()}
      </nav>
      {/* 手機與平板版：右緣 26px 比例書頁色條（純視覺節奏，避免小於 44px 的觸控目標） */}
      <div className="nb-idx nb-idx-edge-strip" aria-hidden="true">
        {segments.map((seg) => (
          <span
            key={seg.index}
            className={`nb-idx-strip-slice ${KIND_CLASS[seg.kind]}`}
            style={{ '--d': seg.durationSec } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * 手機與平板用的展開式段落書籤目錄（每個項目高度 ≥ 44px，鍵盤與觸控都能清楚操作）。
 */
export function MobileSectionIndex({
  segments,
  episodeId,
  onSelect,
}: {
  segments: SectionSegment[];
  episodeId: string;
  onSelect?: (segment: SectionSegment) => void;
}) {
  const [open, setOpen] = useState(false);

  if (!segments.length) return null;

  return (
    <div className="nb-mobile-idx">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="nb-mobile-idx-toggle"
      >
        <span>段落書籤（{segments.length} 段）</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <nav aria-label="段落書籤目錄" className="nb-mobile-idx-list">
          {segments.map((seg) => {
            const cls = `nb-mobile-idx-item ${KIND_CLASS[seg.kind]}`;
            if (onSelect) {
              return (
                <button
                  key={seg.index}
                  type="button"
                  className={cls}
                  onClick={() => {
                    setOpen(false);
                    onSelect(seg);
                  }}
                >
                  <time className="nb-idx-time">{seg.time}</time>
                  <span className="min-w-0 flex-1 text-left">{seg.shortTitle}</span>
                </button>
              );
            }
            return (
              <a
                key={seg.index}
                href={`episodes/${episodeId}/?view=lossless#s-${seg.index}`}
                className={cls}
              >
                <time className="nb-idx-time">{seg.time}</time>
                <span className="min-w-0 flex-1 text-left">{seg.shortTitle}</span>
              </a>
            );
          })}
        </nav>
      )}
    </div>
  );
}
