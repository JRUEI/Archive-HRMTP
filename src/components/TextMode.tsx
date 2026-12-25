'use client';

import type { EpisodeData, EpisodeCard } from '@/lib/markdown';
import { motion, useScroll } from 'framer-motion';
import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { useFocusMode } from './FocusModeProvider';
import { renderBalancedHeading, renderNotebookText } from './NotebookRichText';

function SectionBlock({
  id,
  card,
  isFocusMode,
  onSeek,
}: {
  id: string;
  card: EpisodeCard;
  isFocusMode: boolean;
  onSeek?: (time: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    if (!isFocusMode) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsActive(entry.isIntersecting);
      },
      { rootMargin: '-30% 0px -40% 0px', threshold: 0 },
    );

    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [isFocusMode]);

  const pairs: { term: string; desc: string }[] = [];
  const extras: { kind: 'bullet' | 'para'; text: string }[] = [];

  for (const line of card.content) {
    const m = line.match(/^\*\s*\*\*(.*?)\*\*[：:]?\s*(.*)$/);
    if (m) {
      pairs.push({ term: m[1], desc: m[2] });
      continue;
    }
    const b = line.match(/^\*\s*(.*)$/);
    if (b) {
      extras.push({ kind: 'bullet', text: b[1] });
      continue;
    }
    extras.push({ kind: 'para', text: line });
  }

  return (
    <section
      ref={ref}
      id={id}
      className={`nb-sec transition-opacity duration-300 ${
        isFocusMode
          ? isActive
            ? 'opacity-100 border-l-4 border-[var(--nb-lime)] pl-4'
            : 'opacity-45 cursor-pointer'
          : ''
      }`}
      onClick={() => isFocusMode && ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
    >
      <div className="nb-sec-head">
        {card.time && onSeek ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSeek(card.time ?? '');
            }}
            aria-label={`跳至逐字稿 ${card.time} 並開始播放`}
            className="nb-tm-btn"
          >
            <span className="nb-tm-line">
              <Play size={14} fill="currentColor" aria-hidden="true" className="shrink-0" />
              <span>{card.time}</span>
            </span>
          </button>
        ) : card.time ? (
          <span className="nb-tm-btn cursor-default">
            <span className="nb-tm-line">{card.time}</span>
          </span>
        ) : null}
        {card.tag && <span className="nb-sec-tag">{card.tag}</span>}
      </div>

      <h3 className="nb-sec-h3">{renderBalancedHeading(card.title)}</h3>

      {pairs.length > 0 && (
        <dl className="nb-dl">
          {pairs.map((pair, idx) => (
            <React.Fragment key={idx}>
              <dt>{pair.term}</dt>
              <dd>{renderNotebookText(pair.desc)}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}

      {extras.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 text-[length:var(--fs-body)] leading-relaxed">
          {extras.map((ex, idx) =>
            ex.kind === 'bullet' ? (
              <p key={idx} className="pl-5 relative before:content-['・'] before:absolute before:left-0 before:font-bold">
                {renderNotebookText(ex.text)}
              </p>
            ) : (
              <p key={idx}>{renderNotebookText(ex.text)}</p>
            ),
          )}
        </div>
      )}
    </section>
  );
}

export default function TextMode({
  episode,
  isLossless,
  onSeekSection,
}: {
  episode: EpisodeData;
  isLossless: boolean;
  onSeekSection?: (time: string) => void;
}) {
  // useScroll 不可條件呼叫，維持固定順序
  const { scrollYProgress } = useScroll();
  const { isFocusMode } = useFocusMode();

  if (!isLossless) {
    if (!episode.summary.length) {
      return <p className="text-[length:var(--fs-body)] text-[var(--nb-sub)]">目前尚未收錄精簡總結。</p>;
    }
    return (
      <ul className="nb-sum">
        {episode.summary.map((item, idx) => (
          <li key={idx}>{renderNotebookText(item)}</li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <motion.div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-1.5 bg-[var(--nb-lime)] border-b border-[var(--nb-ink)] origin-left z-[100]"
        style={{ scaleX: scrollYProgress }}
      />
      {episode.cards.length === 0 ? (
        <p className="text-[length:var(--fs-body)] text-[var(--nb-sub)]">目前尚未收錄段落紀錄。</p>
      ) : (
        <div>
          {episode.cards.map((card, idx) => (
            <SectionBlock
              key={idx}
              id={`s-${idx}`}
              card={card}
              isFocusMode={isFocusMode}
              onSeek={onSeekSection}
            />
          ))}
        </div>
      )}
    </>
  );
}
