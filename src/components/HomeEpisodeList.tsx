'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Search, X } from 'lucide-react';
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
            <a href={`episodes/${ep.id}/`} className="group flex min-h-11 items-center gap-3">
              <span className="shrink-0 rounded-full bg-brand-purple/10 dark:bg-zinc-800 px-3 py-1 text-xs font-bold tracking-wider text-brand-purple">
                第 {ep.episodeNumber} 回
              </span>
              <span className="min-w-0 font-bold leading-snug text-zinc-900 dark:text-zinc-100 transition-colors group-hover:text-brand-green-ink">
                {highlight(ep.title, re)}
              </span>
            </a>
            {hits.length > 0 && (
              <ul className="mt-sp-100 flex flex-col">
                {hits.map((hit, i) => (
                  <li key={i}>
                    <a href={hit.href} className="flex items-baseline gap-3 rounded-lg px-2 py-sp-150 -mx-2 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                      <span className="shrink-0 w-16 sm:w-20 truncate text-xs font-bold text-zinc-500 dark:text-zinc-400">{highlight(hit.label, re)}</span>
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

// 一集一列。日期、時間軸節點、集數標籤靠格線的 items-baseline 對齊第一行字，
// 不寫死 padding，標籤大小不同也會自己對上
function EpisodeRow({ ep, isLatest, isLast, isTimeline, isDateInside, isCompact }: {
  ep: EpisodeListItem;
  isLatest: boolean;
  isLast: boolean;
  isTimeline: boolean;
  isDateInside: boolean;
  isCompact: boolean;
}) {
  const dateColumn = isTimeline && !isDateInside;
  const dateColor = isLatest ? 'text-brand-purple' : 'text-zinc-500 dark:text-zinc-400';
  const columns = dateColumn
    ? 'grid-cols-[1.25rem_minmax(0,1fr)] sm:grid-cols-[6rem_1.25rem_minmax(0,1fr)]'
    : isTimeline ? 'grid-cols-[1.25rem_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]';
  const axisColumn = dateColumn ? 'col-start-1 sm:col-start-2' : 'col-start-1';
  const contentColumn = dateColumn ? 'col-start-2 sm:col-start-3' : isTimeline ? 'col-start-2' : 'col-start-1';

  return (
    <li className={`group grid gap-x-sp-150 sm:gap-x-sp-300 ${columns} ${isTimeline ? 'items-baseline' : isLatest ? 'lg:col-span-2' : ''}`}>
      {dateColumn && (
        <div className={`hidden sm:block col-start-1 row-start-1 text-right text-sm font-medium tabular-nums whitespace-nowrap transition-colors group-hover:text-brand-purple ${dateColor}`}>
          {ep.date}
        </div>
      )}

      {isTimeline && (
        <>
          {/* 線：撐滿整列，再往下跨過列距接到下一集 */}
          <div aria-hidden="true" className={`row-start-1 self-stretch justify-self-center w-0.5 ${axisColumn} ${
            isLatest
              ? '-mb-sp-300 sm:-mb-sp-400 bg-gradient-to-b from-transparent via-brand-green via-20% to-zinc-200 dark:to-zinc-800'
              : isLast
                ? 'bg-gradient-to-b from-zinc-200 dark:from-zinc-800 to-transparent'
                : '-mb-sp-300 sm:-mb-sp-400 bg-zinc-200 dark:bg-zinc-800'
          }`} />
          {/* 節點：看不見的字元提供基線，圓點置中在那一行 */}
          <div aria-hidden="true" className={`relative row-start-1 text-center text-sm before:content-['|'] before:invisible ${axisColumn}`}>
            <span className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4 ring-white dark:ring-zinc-950 transition-colors ${
              isLatest ? 'h-5 w-5 bg-brand-green' : 'h-3 w-3 bg-zinc-300 dark:bg-zinc-600 group-hover:bg-brand-purple'
            }`} />
          </div>
        </>
      )}

      <div className={`row-start-1 min-w-0 flex flex-col ${contentColumn}`}>
        {/* 手機或關掉時間軸時，外部日期自己一行 */}
        {!isDateInside && (
          <div className={`mb-sp-100 text-sm font-medium tabular-nums ${isTimeline ? 'sm:hidden' : ''} ${dateColor}`}>
            {ep.date} {isLatest && <span className="text-xs text-zinc-500 dark:text-zinc-400 font-normal ml-sp-100">最新發布</span>}
          </div>
        )}

        {/* 每集一張卡，最新一集只換顏色和標題大小；內距相同，所有文字才會共用一條左緣 */}
        <Link
          href={`/episodes/${ep.id}`}
          className={`group/card flex h-full flex-col gap-y-sp-100 rounded-2xl border p-sp-200 sm:p-sp-300 transition-colors ${
            isLatest
              ? 'border-brand-green/40 bg-brand-green/5 hover:border-brand-green'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-brand-purple'
          }`}
        >
          <div className="flex items-start gap-sp-100">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-sp-100 font-bold tracking-wider">
              <span className={`rounded-full px-sp-150 py-sp-050 ${isLatest ? 'text-sm bg-brand-green-ink text-on-brand-green' : 'text-xs bg-brand-purple/10 dark:bg-zinc-800 text-brand-purple'}`}>
                第 {ep.episodeNumber} 回
              </span>
              <span className={`rounded-full px-sp-150 py-sp-050 ${isLatest ? 'text-sm' : 'text-xs'} ${ep.guest ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300'}`}>
                {ep.guest ? `來賓：${ep.guest}` : '個人回'}
              </span>
              {isDateInside && (
                <span className={`ml-auto text-sm font-medium tracking-normal tabular-nums whitespace-nowrap dark:text-zinc-400 ${isLatest ? 'text-zinc-600' : 'text-zinc-500'}`}>
                  {ep.date} {isLatest && <span className="text-xs text-brand-purple ml-sp-050">最新</span>}
                </span>
              )}
            </div>
            {/* 平常就看得出可以點；高度等於標籤一行，才會對齊第一行 */}
            <ChevronRight aria-hidden="true" size={18} className={`shrink-0 text-zinc-500 dark:text-zinc-400 transition-colors group-hover/card:text-brand-green-ink ${isLatest ? 'h-7' : 'h-6'}`} />
          </div>

          <h2 className={`font-bold text-balance wrap-anywhere text-zinc-900 dark:text-zinc-100 transition-colors group-hover/card:text-brand-green-ink ${
            isLatest && !isCompact ? 'text-2xl sm:text-[2rem] leading-snug sm:leading-snug' : 'text-xl leading-snug'
          }`}>
            {ep.title}
          </h2>

          {/* trim-start：摘要開頭的『 左半是空的，不收掉會看起來縮排 */}
          {!isCompact && (
            <p className="line-clamp-2 sm:line-clamp-3 max-w-[40em] leading-[1.75] text-base text-zinc-600 dark:text-zinc-400 [text-spacing-trim:trim-start]">
              {ep.summary || '點擊查看本集精華與完整文字紀錄。'}
            </p>
          )}
        </Link>
      </div>
    </li>
  );
}

export default function HomeEpisodeList({ episodes }: { episodes: EpisodeListItem[] }) {
  const { isTimeline, isDateInside, isCompact } = useHomeLayout();
  const [query, setQuery] = useState('');

  // The episodes are already sorted from the source

  return (
    <div className="flex flex-col gap-sp-300 sm:gap-sp-400">
      {/* 跨集搜尋：標題、精簡總結、段落標題（逐字稿不收） */}
      <div className="relative">
        <Search size={18} aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="搜尋各集"
          placeholder="搜尋各集標題、總結、段落（如：鯛飯、合宿）"
          className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 py-sp-150 pl-sp-600 pr-sp-200 text-base text-ellipsis text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-400 shadow-sm transition focus:outline-none focus:border-brand-green [&::-webkit-search-cancel-button]:appearance-none not-placeholder-shown:pr-sp-600"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="清除搜尋"
            title="清除搜尋"
            className="absolute right-0.5 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {query.trim() ? <SearchResults episodes={episodes} query={query} /> : (
        // 列距 24/32 是既定基準；卡片內只用 8。
        // 電腦版兩欄，順序是先左右再往下；打開時間軸時線要連續，改回單欄
        <ol className={`grid grid-cols-[minmax(0,1fr)] gap-sp-300 sm:gap-sp-400 ${isTimeline ? '' : 'lg:grid-cols-2'}`}>
          {episodes.map((ep, index) => (
            <EpisodeRow
              key={ep.id}
              ep={ep}
              isLatest={index === 0}
              isLast={index === episodes.length - 1}
              isTimeline={isTimeline}
              isDateInside={isDateInside}
              isCompact={isCompact}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
