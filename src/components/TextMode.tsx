'use client';

import { EpisodeData, EpisodeCard } from '@/lib/markdown';
import { motion, useScroll } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import React, { useEffect, useRef, useState } from 'react';
import { useFocusMode } from './FocusModeProvider';
import { Play } from 'lucide-react';

// 精簡總結與段落紀錄共用兩欄：左欄 160 放標籤，右欄放內文（18px 約 37 字），切分頁時左緣不跳
const columns = 'grid md:grid-cols-[10rem_minmax(0,1fr)] md:gap-x-sp-300 md:items-baseline';
const body = 'text-pretty text-base md:text-lg leading-[1.75] md:leading-[1.75] text-zinc-700 dark:text-zinc-300';

function SectionBlock({ id, card, isFocusMode, onSeek }: { id: string, card: EpisodeCard, isFocusMode: boolean, onSeek?: (time: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    if (!isFocusMode) return;

    const observer = new IntersectionObserver(([entry]) => {
      setIsActive(entry.isIntersecting);
    }, { rootMargin: '-30% 0px -40% 0px', threshold: 0 });

    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [isFocusMode]);

  return (
    <div
      ref={ref}
      id={id}
      className={`relative scroll-mt-24 transition-all duration-500 ease-out ${isFocusMode ? 'cursor-pointer' : ''} ${isFocusMode && !isActive ? 'opacity-40 scale-95' : 'opacity-100 scale-100'} ${isFocusMode && isActive ? 'bg-zinc-50 dark:bg-[#1c1924] shadow-[inset_0_0_0_1px_rgba(139,92,246,0.1)] rounded-3xl p-sp-200 md:p-sp-400 -mx-sp-200 md:-mx-sp-400' : ''}`}
      onClick={() => isFocusMode && ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
    >
      {/* Timeline Line */}
      <div className={`hidden sm:block absolute top-0 bottom-0 rounded-full transition-all duration-500 w-1.5 left-0 bg-gradient-to-b from-brand-purple to-brand-green shadow-[0_0_12px_rgba(139,92,246,0.6)] ${isFocusMode && isActive ? 'opacity-100' : 'opacity-0'}`} />
      
      {/* 標籤＋時間碼在左欄（窄版在標題上方一列），標題對齊右欄內文 */}
      <div className={`${columns} gap-y-sp-050`}>
        <div className="flex flex-wrap items-center gap-x-sp-100">
        {card.tag && (
          <div className={`inline-flex justify-self-start transition-all duration-500`}>
            <span className={`text-brand-purple dark:text-[#d8b4fe] border border-brand-purple/50 dark:border-[#a855f7] bg-transparent px-sp-150 py-sp-050 rounded-full text-xs font-bold tracking-wider shadow-[0_0_8px_rgba(168,85,247,0.3)]`}>
              {card.tag}
            </span>
          </div>
        )}
        {card.time && onSeek && (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onSeek(card.time ?? '');
            }}
            title="跳到逐字稿這一段，從這裡開始播"
            className="group/time shrink-0 inline-flex min-h-11 min-w-11 items-center cursor-pointer"
          >
            {/* 按鈕本身 44 高，看得到的底色只有裡面這塊 */}
            <span className="inline-flex items-center gap-sp-075 px-sp-100 py-sp-050 rounded-lg font-mono text-sm font-bold tabular-nums bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 group-hover/time:bg-brand-purple/15 group-hover/time:text-brand-purple transition-colors">
            <Play size={12} fill="currentColor" className="shrink-0" />
            {card.time}
            </span>
          </button>
        )}
        </div>
        <h3 className="min-w-0 text-xl md:text-2xl leading-snug md:leading-snug text-balance font-bold text-zinc-900 dark:text-zinc-100 m-0 tracking-tight">
          {card.title}
        </h3>
      </div>
      <div className="mt-sp-200 flex flex-col gap-sp-200">
        {card.content.map((line, lineIdx) => {
          const cardMatch = line.match(/^\*\s*\*\*(.*?)\*\*[：:]?\s*(.*)$/);
          if (cardMatch) {
            const title = cardMatch[1];
            const text = cardMatch[2];
            return (
              <div key={lineIdx} className={columns}>
                <div className="text-brand-green-ink text-base font-bold">
                  {title}
                </div>
                <div className={body}>
                  {text}
                </div>
              </div>
            );
          }

          // Normal bullet list item (without strong tag at start)
          const bulletMatch = line.match(/^\*\s*(.*)$/);
          if (bulletMatch) {
            return (
              <ul key={lineIdx} className="md:ml-46">
                <li className={`${body} ml-sp-250 list-disc marker:text-[#d8b4fe]`}>
                  {bulletMatch[1]}
                </li>
              </ul>
            );
          }

          return (
            <p key={lineIdx} className={`${body} md:ml-46`}>
              {line}
            </p>
          );
        })}
      </div>
    </div>
  );
}

export default function TextMode({ episode, isLossless, onSeekSection }: { episode: EpisodeData, isLossless: boolean, onSeekSection?: (time: string) => void }) {
  // Note: useScroll runs even in summary mode because React hooks cannot be called conditionally
  const { scrollYProgress } = useScroll();
  const { isFocusMode } = useFocusMode();

  if (!isLossless) {
    return (
      <div className={`w-full ${columns} gap-y-sp-200`}>
        <h2 className="text-xl font-bold text-brand-purple">精簡總結</h2>
        <ul className="flex flex-col gap-sp-300">
          {episode.summary.map((item, idx) => (
            <li key={idx} className={body}>
              <ReactMarkdown>{item}</ReactMarkdown>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <>
      <motion.div
        className="fixed top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-brand-purple to-brand-green origin-left z-[100]"
        style={{ scaleX: scrollYProgress }}
      />
      <div className="w-full">
        <h2 className="text-xl font-bold text-brand-purple mb-sp-300">節目文字全紀錄</h2>
        
        <div className="flex flex-col gap-sp-600 md:gap-sp-800">
          {episode.cards.map((card, idx) => (
            <SectionBlock key={idx} id={`s-${idx}`} card={card} isFocusMode={isFocusMode} onSeek={onSeekSection} />
          ))}
        </div>
      </div>
    </>
  );
}
