'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { BarChart3, X } from 'lucide-react';
import type { EpisodeListItem } from '@/lib/markdown';
import {
  formatDurationMinutes,
  formatFullDate,
  formatMonthDay,
  type SectionSegment,
} from '@/lib/notebook';
import { useHomeLayout } from './HomeLayoutProvider';
import { renderBalancedHeading, renderNotebookText } from './NotebookRichText';
import { SectionIndexRail } from './SectionIndexRail';

type Hit = { href: string; label: string; text: string };

const SEG_CLASS: Record<SectionSegment['kind'], string> = {
  edge: 'nb-seg-slice nb-seg-edge',
  unit: 'nb-seg-slice nb-seg-unit',
  talk: 'nb-seg-slice',
};

// 一集要所有詞都出現才算命中；列出含任一詞的行，最多 5 行。
// 結果連結使用相對路徑的一般 <a>：在正式站子路徑下會自動帶上 /Archive-HRMTP/，
// 且整頁載入才能讓 EpisodeViewer 在初始載入即從網址讀到 ?view 與 #s-N。
function searchEpisodes(episodes: EpisodeListItem[], terms: string[]) {
  const has = (s: string) => terms.some((t) => s.toLowerCase().includes(t));
  return episodes.flatMap((ep) => {
    const sectionText = ep.sections.map((s) => `${s.tag} ${s.title}`);
    const all = [ep.title, ep.guest || '', ...ep.summaryLines, ...sectionText].join('\n').toLowerCase();
    if (!terms.every((t) => all.includes(t))) return [];
    const hits: Hit[] = [
      ...ep.summaryLines.filter(has).map((text) => ({ href: `episodes/${ep.id}/`, label: '總結', text })),
      ...ep.sections.flatMap((s, i) =>
        has(sectionText[i])
          ? [{ href: `episodes/${ep.id}/?view=lossless#s-${i}`, label: s.time || s.tag || '段落', text: s.title }]
          : [],
      ),
    ];
    return [{ ep, hits: hits.slice(0, 5) }];
  });
}

function highlight(text: string, re: RegExp): ReactNode {
  return text.split(re).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="nb-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function SearchResults({ episodes, query }: { episodes: EpisodeListItem[]; query: string }) {
  const trimmed = query.trim();
  const terms = [...new Set(trimmed.toLowerCase().split(/\s+/).filter(Boolean))];
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const results = searchEpisodes(episodes, terms);

  if (!results.length) {
    return (
      <div className="nb-results">
        <div className="nb-hit" aria-live="polite">
          <p className="font-bold text-[length:var(--fs-body)]">
            {episodes.length} 回裡都沒有找到「{trimmed}」。
          </p>
          <p className="mt-2 text-[length:var(--fs-meta)] text-[var(--nb-sub)]">
            換個寫法試試（例如把漢字換成假名）；逐字稿全文請到各集「逐字稿」分頁用「完整字幕」搜尋。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="nb-results">
      <p aria-live="polite" className="nb-results-count">
        {results.length} 回有「{trimmed}」
      </p>
      <ul className="nb-stack">
        {results.map(({ ep, hits }) => (
          <li key={ep.id} className="nb-hit">
            <a href={`episodes/${ep.id}/`} className="nb-hit-title">
              <span className="nb-ep-badge text-[length:var(--fs-meta)]">第 {ep.episodeNumber} 回</span>
              <span className="min-w-0 flex-1">{highlight(ep.title, re)}</span>
            </a>
            {hits.length > 0 && (
              <ul className="mt-2">
                {hits.map((hit, i) => (
                  <li key={i}>
                    <a href={hit.href} className="nb-hit-line">
                      <span className="nb-hit-label">{highlight(hit.label, re)}</span>
                      <span className="min-w-0">{highlight(hit.text, re)}</span>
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

function SegmentBar({ sections }: { sections: SectionSegment[] }) {
  if (!sections.length) return null;
  return (
    <span className="nb-seg" aria-hidden="true">
      {sections.map((seg) => (
        <i
          key={seg.index}
          className={SEG_CLASS[seg.kind]}
          style={{ '--d': seg.durationSec } as CSSProperties}
        />
      ))}
    </span>
  );
}

export default function HomeEpisodeList({ episodes }: { episodes: EpisodeListItem[] }) {
  const { isTimeline, isDateInside, isCompact } = useHomeLayout();
  const [query, setQuery] = useState('');

  if (!episodes.length) {
    return (
      <section className="nb-sheet nb-sheet-first nb-sheet-full">
        <p className="text-[length:var(--fs-body)]">目前尚未收錄任何集數。</p>
      </section>
    );
  }

  const latest = episodes[0];
  const older = episodes.slice(1);
  const oldest = episodes[episodes.length - 1];
  const latestPoints = latest.summaryLines.slice(0, 3);
  const hasLatestSections = latest.sections.length > 0;
  const heroMinHeight = hasLatestSections ? Math.max(580, latest.sections.length * 40) : 0;

  return (
    <div>
      {/* 最新一回：打開筆記本的第一頁，右緣是照真實時間排的段落索引貼 */}
      {!isDateInside && (
        <p className="nb-ext-date">
          {formatFullDate(latest.date)} ・ 最新一回
        </p>
      )}
      <section
        className={`nb-sheet nb-sheet-first${hasLatestSections ? '' : ' nb-sheet-full'}`}
        style={heroMinHeight ? ({ '--hero-mh': `${heroMinHeight}px` } as CSSProperties) : undefined}
      >
        <SectionIndexRail segments={latest.sections} episodeId={latest.id} />

        <p className="nb-meta-line">
          <span className="nb-ep-badge">第 {latest.episodeNumber} 回</span>
          {isDateInside && <span>{formatMonthDay(latest.date)}</span>}
          <span>{latest.guest ? `來賓 ${latest.guest}` : '一個人播出'}</span>
        </p>

        <h1 className="nb-hero-title">
          <Link href={`/episodes/${latest.id}`}>
            {renderBalancedHeading(latest.title)}
          </Link>
        </h1>

        {!isCompact && latestPoints.length > 0 && (
          <ul className="nb-pts">
            {latestPoints.map((pt, idx) => (
              <li key={idx}>{renderNotebookText(pt)}</li>
            ))}
          </ul>
        )}

        <div className="nb-go">
          <Link href={`/episodes/${latest.id}`} className="nb-btn">
            讀這一回
          </Link>
          {latest.youtubeUrl && (
            <a
              href={latest.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-btn nb-btn-outline"
            >
              YouTube 收聽
            </a>
          )}
          <Link href="/stats" className="nb-btn nb-btn-outline nb-go-stats">
            <BarChart3 size={18} aria-hidden="true" className="shrink-0" />
            <span>節目數據</span>
          </Link>
        </div>
      </section>

      {/* 書口疊頁與全站搜尋 */}
      <section aria-labelledby="stack-heading">
        <div className="nb-stackhead">
          <div>
            <h2 id="stack-heading" className="nb-h2">
              已經累積 {episodes.length} 頁
            </h2>
            <p className="nb-stack-desc">
              紙越厚，那一回越長。頁緣的綠色是節目單元佔的時間。
            </p>
          </div>

          <form
            className="nb-stackhead-search"
            role="search"
            onSubmit={(e) => e.preventDefault()}
          >
            <label htmlFor="home-search" className="nb-search-label">
              搜尋全部 {episodes.length} 回
            </label>
            <div className="relative">
              <input
                id="home-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                placeholder="例如：素麵、キラキラ、今泉りおな"
                className="nb-input pr-12 [&::-webkit-search-cancel-button]:appearance-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清除搜尋"
                  className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex size-11 items-center justify-center text-[var(--nb-ink)] cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </form>
        </div>

        {query.trim() ? (
          <SearchResults episodes={episodes} query={query} />
        ) : (
          <div>
            <ol className="nb-stack">
              {older.map((ep) => {
                const minutes = formatDurationMinutes(ep.durationSec);
                const pageLink = (
                  <Link
                    href={`/episodes/${ep.id}`}
                    className="nb-pg"
                    style={{ '--len': (ep.durationSec / 60).toFixed(1) } as CSSProperties}
                  >
                    <span className="nb-pg-n">{ep.episodeNumber}</span>
                    <span className="nb-pg-t">{renderBalancedHeading(ep.title)}</span>
                    <span className="nb-pg-d">
                      {isDateInside && (
                        <>
                          <span>{formatMonthDay(ep.date)}</span>
                          <br className="nb-pg-d-br" />
                        </>
                      )}
                      <span>{minutes} 分鐘</span>
                    </span>
                    <SegmentBar sections={ep.sections} />
                    {ep.guest && <span className="nb-guest">{ep.guest}</span>}
                  </Link>
                );

                return (
                  <li key={ep.id}>
                    {!isDateInside && (
                      <p className="nb-ext-date">{formatFullDate(ep.date)}</p>
                    )}
                    {isTimeline ? (
                      <div className="nb-timeline-row">
                        <div className="nb-timeline-rail" aria-hidden="true">
                          <span className="nb-timeline-line" />
                          <span className="nb-timeline-dot" />
                        </div>
                        <div className="min-w-0">{pageLink}</div>
                      </div>
                    ) : (
                      pageLink
                    )}
                  </li>
                );
              })}
            </ol>

            <p className="nb-cover-band nb-dark-surface">
              {oldest?.date ? `${formatFullDate(oldest.date)}從第 ${oldest.episodeNumber} 頁開始。` : ''}
              每月第 2、4 個週六播出。
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
