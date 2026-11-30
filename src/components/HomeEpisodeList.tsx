'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Search, X } from 'lucide-react';
import type { EpisodeListItem } from '@/lib/markdown';
import { useHomeLayout } from './HomeLayoutProvider';

type Hit = { href: string; label: string; text: string };

// 一集要所有詞都出現才算命中；列出含任一詞的行，最多 5 行。
// 結果連結是相對路徑的一般 <a>：相對路徑在正式站會自動帶上 /Archive-HRMTP/；
// 整頁載入才能讓 EpisodeViewer 開頁時從網址讀到 ?view（client 導航讀到的是舊網址）
function searchEpisodes(episodes: EpisodeListItem[], terms: string[]) {
  const has = (s: string) => terms.some(t => s.toLowerCase().includes(t));
  return episodes.flatMap(ep => {
    const sectionText = ep.sections.map(s => `${s.tag} ${s.title}`);
    const all = [ep.title, ...ep.summaryLines, ...sectionText].join('\n').toLowerCase();
    if (!terms.every(t => all.includes(t))) return [];
    const hits: Hit[] = [
      ...ep.summaryLines.filter(has).map(text => ({ href: `episodes/${ep.id}/`, label: '總結', text })),
      ...ep.sections.flatMap((s, i) => has(sectionText[i])
        ? [{ href: `episodes/${ep.id}/?view=lossless#s-${i}`, label: s.tag || '段落', text: s.title }]
        : []),
    ];
    return [{ ep, hits: hits.slice(0, 5) }];
  });
}

function highlight(text: string, re: RegExp): ReactNode {
  // split 帶捕捉群組：奇數位置就是命中的字
  return text.split(re).map((part, i) => i % 2
    ? <mark key={i} className="rounded-sm bg-brand-green/20 text-inherit">{part}</mark>
    : part);
}

function SearchResults({ episodes, query }: { episodes: EpisodeListItem[]; query: string }) {
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  const re = new RegExp(`(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const results = searchEpisodes(episodes, terms);

  if (!results.length) {
    return (
      <p aria-live="polite" className="py-10 text-center text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
        沒有找到含「{query.trim()}」的集數。<br />
        逐字稿沒有收進這裡的搜尋，請到各集「逐字稿」分頁用「完整字幕」搜尋。
      </p>
    );
  }

  return (
    <div>
      <p aria-live="polite" className="mb-3 px-1 text-sm font-medium text-zinc-500 dark:text-zinc-400">找到 {results.length} 回</p>
      <ul className="flex flex-col gap-4">
        {results.map(({ ep, hits }) => (
          <li key={ep.id} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5">
            <a href={`episodes/${ep.id}/`} className="group flex items-center gap-3">
              <span className="shrink-0 rounded-full bg-brand-purple/10 dark:bg-zinc-800 px-3 py-1 text-xs font-bold tracking-wider text-brand-purple">
                第 {ep.episodeNumber} 回
              </span>
              <span className="min-w-0 font-bold leading-snug text-zinc-900 dark:text-zinc-100 transition-colors group-hover:text-brand-green">
                {highlight(ep.title, re)}
              </span>
            </a>
            {hits.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1">
                {hits.map((hit, i) => (
                  <li key={i}>
                    <a href={hit.href} className="flex items-baseline gap-3 rounded-lg px-2 py-1.5 -mx-2 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                      <span className="shrink-0 w-16 sm:w-20 truncate text-xs font-bold text-zinc-400 dark:text-zinc-500">{highlight(hit.label, re)}</span>
                      <span className="min-w-0 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{highlight(hit.text, re)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HomeEpisodeList({ episodes }: { episodes: EpisodeListItem[] }) {
  const { isTimeline, isDateInside, isCompact } = useHomeLayout();
  const [query, setQuery] = useState('');

  // The episodes are already sorted from the source

  return (
    <div className="max-w-4xl mx-auto mb-20 flex flex-col gap-6 sm:gap-8">
      {/* 跨集搜尋：標題、精簡總結、段落標題（逐字稿不收） */}
      <div className="relative">
        <Search size={18} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="搜尋各集"
          placeholder="搜尋各集標題、總結、段落（如：鯛飯、合宿）"
          className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 py-3 pl-11 pr-11 text-sm sm:text-base text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 shadow-sm transition focus:outline-none focus:border-brand-green [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="清除搜尋"
            title="清除搜尋"
            className="absolute right-3 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {query.trim() ? <SearchResults episodes={episodes} query={query} /> : (
      <div className="relative">
        <div className="flex flex-col gap-6 sm:gap-8">
          {episodes.map((ep, index) => {
            const isLatest = index === 0;

            return (
              <div key={ep.id} className={`flex relative group transition-all duration-300 ${isTimeline ? 'gap-0 sm:gap-4' : 'gap-0'}`}>
                {/* 左側外部日期 */}
                <div className={`hidden sm:flex shrink-0 items-start text-right overflow-hidden transition-all duration-500 ${isTimeline && !isDateInside ? 'w-24 md:w-28 opacity-100 pr-3 pt-[26px]' : 'w-0 opacity-0 pr-0 pt-0'}`}>
                  <div className={`font-medium tracking-wide text-sm transition-colors ml-auto whitespace-nowrap ${isLatest ? 'text-brand-purple' : 'text-zinc-500 dark:text-zinc-400 group-hover:text-brand-purple'}`}>
                    {ep.date}
                  </div>
                </div>

                {/* 中央時間軸節點與線 */}
                <div className={`relative flex flex-col shrink-0 transition-all duration-500 ${isTimeline ? 'w-6 sm:w-8 opacity-100 mr-3 sm:mr-4' : 'w-0 opacity-0 mr-0 pointer-events-none'}`}>
                  {/* 節點圓圈 (固定 Y 軸: top 36px) */}
                  <div className={`
                    absolute top-[36px] -translate-y-1/2 left-1/2 -translate-x-1/2 rounded-full z-10 ring-4 ring-slate-50 dark:ring-zinc-950 transition-all duration-300 
                    ${isLatest ? 'w-5 h-5 bg-brand-green' : 'w-4 h-4 bg-zinc-300 dark:bg-zinc-700 group-hover:bg-brand-purple'}
                  `}></div>

                  {/* 連接下一集的垂直線 (起點 36px, 終點跨越 Gap 抵達下一個 36px：36 + 列表 gap 24/32) */}
                  <div className={`absolute w-1 left-1/2 -translate-x-1/2 transition-all duration-300 z-0 ${
                    index === episodes.length - 1
                      ? 'top-[36px] h-32 bg-gradient-to-b from-zinc-200 dark:from-zinc-800 to-transparent'
                      : (isLatest
                          ? 'top-[36px] bottom-[-60px] sm:bottom-[-68px] bg-gradient-to-b from-brand-green to-zinc-200 dark:to-zinc-800'
                          : 'top-[36px] bottom-[-60px] sm:bottom-[-68px] bg-zinc-200 dark:bg-zinc-800 group-hover:bg-brand-purple/50')
                  }`}></div>
                </div>

                {/* 右側卡片內容 */}
                <div className="flex-1 transition-all duration-300 min-w-0">
                  {/* 手機版或外部日期顯示 (當 isDateInside 為 false 時才顯示) */}
                  {!isDateInside && (
                    <div className={`
                      font-medium tracking-wide mb-2 transition-all duration-300
                      ${isTimeline ? 'sm:hidden pt-6' : 'block pt-2'}
                      ${isLatest ? 'text-brand-purple' : 'text-zinc-500 dark:text-zinc-400'}
                    `}>
                      {ep.date} {isLatest && <span className="text-xs text-zinc-400 font-normal ml-2">最新發布</span>}
                    </div>
                  )}
                  
                  <Link href={`/episodes/${ep.id}`} className={`block bg-white dark:bg-zinc-900 rounded-2xl transition-all duration-300 relative overflow-hidden group/card
                    ${isCompact ? 'p-4 md:p-5' : 'p-6 md:p-8'}
                    border border-zinc-200 dark:border-zinc-800 hover:shadow-lg hover:-translate-y-1 hover:border-brand-green/30 dark:hover:border-brand-green/30
                  `}>
                    {/* 特效光暈 */}
                    
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-4 relative z-10 transition-all duration-300">
                        <div className="flex flex-wrap gap-2">
                            {/* Option A (Modified): Latest is bright green, others are original purple */}
                            {isLatest ? (
                              <span className="bg-brand-green text-white px-4 py-1.5 rounded-full text-sm font-bold tracking-wider shadow-sm transition-colors">
                                  第 {ep.episodeNumber} 回
                              </span>
                            ) : (
                              <span className="bg-brand-purple/10 dark:bg-zinc-800 text-brand-purple px-4 py-1.5 rounded-full text-sm font-bold tracking-wider transition-colors">
                                  第 {ep.episodeNumber} 回
                              </span>
                            )}
                            <span className={`px-4 py-1.5 rounded-full text-sm font-bold tracking-wider ${ep.guest ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300'}`}>
                                {ep.guest ? `來賓：${ep.guest}` : '個人回'}
                            </span>
                        </div>
                        
                        {/* 內部日期 (原版樣式，當 isDateInside 為 true 時顯示) */}
                        {isDateInside && (
                          <div className="text-zinc-500 dark:text-zinc-400 text-sm font-medium tracking-wide whitespace-nowrap mt-2 sm:mt-0">
                              {ep.date} {isLatest && <span className="text-xs text-brand-purple ml-1">最新</span>}
                          </div>
                        )}
                    </div>
                    
                    <h2 className={`font-bold text-zinc-900 dark:text-zinc-100 group-hover/card:text-brand-green transition-all duration-300 leading-snug relative z-10 
                      ${isCompact ? 'text-xl md:text-xl mb-0' : 'text-2xl md:text-3xl mb-4'}
                    `}>
                        {ep.title}
                    </h2>
                    
                    <div className={`transition-all duration-300 overflow-hidden relative z-10 ${isCompact ? 'max-h-0 opacity-0' : 'max-h-[200px] opacity-100 mt-4'}`}>
                        <p className="text-zinc-600 dark:text-zinc-400 text-base md:text-lg line-clamp-2 leading-relaxed">
                            {ep.summary || '點擊查看本集精華與完整文字紀錄。'}
                        </p>
                    </div>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
