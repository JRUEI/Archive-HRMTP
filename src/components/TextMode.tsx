'use client';

import { EpisodeData, EpisodeCard } from '@/lib/markdown';
import { motion, useScroll } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import React, { useEffect, useRef, useState } from 'react';
import { useFocusMode } from './FocusModeProvider';
import { Play } from 'lucide-react';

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
      className={`relative scroll-mt-24 transition-all duration-500 ease-out ${isFocusMode ? 'cursor-pointer' : ''} ${isFocusMode && !isActive ? 'opacity-40 scale-95' : 'opacity-100 scale-100'} ${isFocusMode && isActive ? 'bg-zinc-50 dark:bg-[#1c1924] shadow-[inset_0_0_0_1px_rgba(139,92,246,0.1)] rounded-3xl p-6 md:p-8 -mx-6 md:-mx-8' : ''}`}
      onClick={() => isFocusMode && ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
    >
      {/* Timeline Line */}
      <div className={`hidden sm:block absolute top-0 bottom-0 rounded-full transition-all duration-500 w-1.5 left-0 bg-gradient-to-b from-brand-purple to-brand-green shadow-[0_0_12px_rgba(139,92,246,0.6)] ${isFocusMode && isActive ? 'opacity-100' : 'opacity-0'}`} />
      
      {/* 時間碼緊貼標籤右邊。窄版標籤＋時間碼一列、標題另起一行；寬版三者排成一列 */}
      <div className="mb-8 grid grid-cols-[auto_auto_1fr] items-center gap-4 sm:flex">
        {card.tag && (
          <div className={`inline-flex justify-self-start transition-all duration-500`}>
            <span className={`text-brand-purple dark:text-[#d8b4fe] border border-brand-purple/50 dark:border-[#a855f7] bg-transparent px-4 py-1.5 rounded-full text-sm font-bold tracking-widest shadow-[0_0_8px_rgba(168,85,247,0.3)]`}>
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
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-mono text-sm font-bold tabular-nums bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-brand-purple/15 hover:text-brand-purple transition-colors cursor-pointer"
          >
            <Play size={12} fill="currentColor" className="shrink-0" />
            {card.time}
          </button>
        )}
        <h3 className="col-span-3 min-w-0 text-2xl font-bold text-zinc-900 dark:text-zinc-100 m-0 tracking-tight">
          {card.title}
        </h3>
      </div>
      <div className="mt-6 space-y-4">
        {card.content.map((line, lineIdx) => {
          const cardMatch = line.match(/^\*\s*\*\*(.*?)\*\*[：:]?\s*(.*)$/);
          if (cardMatch) {
            const title = cardMatch[1];
            const text = cardMatch[2];
            return (
              <div key={lineIdx} className="bg-white dark:bg-[#1a1a20] border border-zinc-200 dark:border-zinc-800/80 rounded-2xl p-5 md:p-6 flex flex-col md:flex-row gap-4 md:gap-8 hover:bg-zinc-50 dark:hover:bg-[#1f1f26] transition-colors shadow-sm dark:shadow-none">
                <div className="text-emerald-600 dark:text-brand-green text-lg md:w-32 shrink-0 mt-0.5 tracking-wider font-bold">
                  {title}
                </div>
                <div className="text-zinc-700 dark:text-zinc-400 text-lg leading-relaxed m-0 flex-1">
                  {text}
                </div>
              </div>
            );
          }

          // Normal bullet list item (without strong tag at start)
          const bulletMatch = line.match(/^\*\s*(.*)$/);
          if (bulletMatch) {
            return (
              <ul key={lineIdx} className="space-y-4 my-6 pl-0">
                <li className="text-lg leading-relaxed text-zinc-700 dark:text-zinc-300 pl-6 list-disc marker:text-[#d8b4fe]">
                  {bulletMatch[1]}
                </li>
              </ul>
            );
          }

          return (
            <p key={lineIdx} className="text-lg leading-relaxed text-zinc-700 dark:text-zinc-300 my-4">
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
      <div className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 md:p-12 shadow-xl prose dark:prose-invert prose-brand max-w-none text-zinc-800 dark:text-zinc-200">
        <h2 className="text-2xl font-bold text-brand-purple mb-6 pb-4 border-b border-zinc-200 dark:border-zinc-800">精簡總結</h2>
        <ul className="space-y-4">
          {episode.summary.map((item, idx) => (
            <li key={idx} className="text-lg leading-relaxed text-zinc-700 dark:text-zinc-300">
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
      <div className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 md:p-12 shadow-xl prose dark:prose-invert max-w-none">
        <h2 className="text-2xl font-bold text-brand-purple mb-8 pb-4 border-b border-zinc-200 dark:border-zinc-800">節目文字全紀錄</h2>
        
        <div className="space-y-8">
          {episode.cards.map((card, idx) => (
            <SectionBlock key={idx} id={`s-${idx}`} card={card} isFocusMode={isFocusMode} onSeek={onSeekSection} />
          ))}
        </div>
      </div>
    </>
  );
}
