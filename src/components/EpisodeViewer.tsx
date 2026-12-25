'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { EpisodeData } from '@/lib/markdown';
import { toSeconds } from '@/lib/clips';
import { useHydrated } from '@/lib/client-state';
import { buildSectionSegments, formatMonthDay, type SectionSegment } from '@/lib/notebook';
import { YouTubeIcon } from './BrandIcons';
import { renderBalancedHeading } from './NotebookRichText';
import { MobileSectionIndex, SectionIndexRail } from './SectionIndexRail';
import TextMode from './TextMode';
import ClipsMode from './ClipsMode';
import TranscriptMode from './TranscriptMode';

const CardMode = dynamic(() => import('./CardMode'), {
  ssr: false,
  loading: () => (
    <div className="w-full min-h-[420px] flex items-center justify-center text-[length:var(--fs-body)] text-[var(--nb-sub)]">
      載入圖卡中...
    </div>
  ),
});

type View = 'summary' | 'lossless' | 'clips' | 'transcript';

// 網址記分頁與跳播秒數：?view=lossless、?t=754.3（有 t 就是逐字稿）。精簡總結是預設，不寫參數
function readUrlState(episode: EpisodeData): { view: View; t?: number } {
  if (typeof window === 'undefined') return { view: 'summary' };
  const params = new URLSearchParams(window.location.search);
  const t = Number(params.get('t'));
  const canPlay = !!episode.youtubeUrl && (episode.transcript?.length ?? 0) > 0;
  if (canPlay && params.has('t') && Number.isFinite(t) && t >= 0) return { view: 'transcript', t };
  const view = params.get('view');
  if (view === 'lossless' || view === 'transcript') return { view };
  if (view === 'clips' && episode.clips.length > 0) return { view };
  return { view: 'summary' };
}

function writeUrl(query: string) {
  window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname);
}

// 畫面視角定位：底部對齊字幕群底下 10px，剛好露出上方影片時間軸
function scrollToPlayerStage() {
  const tryScroll = () => {
    const subtitleEl = document.getElementById('transcript-subtitle-group');
    const playerEl = document.getElementById('transcript-player-stage');

    if (subtitleEl) {
      const subtitleRect = subtitleEl.getBoundingClientRect();
      const subtitleBottom = window.scrollY + subtitleRect.bottom;

      let targetScrollY = subtitleBottom + 10 - window.innerHeight;
      if (playerEl) {
        const playerRect = playerEl.getBoundingClientRect();
        const playerTop = window.scrollY + playerRect.top;
        const minScrollY = playerTop - 24;
        if (targetScrollY < minScrollY) {
          targetScrollY = minScrollY;
        }
      }

      window.scrollTo({
        top: Math.max(0, targetScrollY),
        behavior: 'smooth',
      });
      return true;
    } else if (playerEl) {
      playerEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return true;
    }
    return false;
  };

  if (!tryScroll()) {
    setTimeout(tryScroll, 100);
    setTimeout(tryScroll, 300);
  }
}

export interface EpisodeNavItem {
  id: string;
  episodeNumber: number;
  title: string;
}

export default function EpisodeViewer({
  episode,
  prev,
  next,
}: {
  episode: EpisodeData;
  /** 上一回（較舊）／下一回（較新） */
  prev?: EpisodeNavItem;
  next?: EpisodeNavItem;
}) {
  const hydrated = useHydrated();
  const [initial] = useState(() => readUrlState(episode));
  const [viewState, setViewType] = useState<View>(initial.view);
  const viewType: View = hydrated ? viewState : 'summary';
  const [isCardMode, setIsCardMode] = useState(false);
  const [cardStartClip, setCardStartClip] = useState<number>();
  const [visited, setTranscriptVisited] = useState(initial.view === 'transcript');
  const transcriptVisited = hydrated && visited;
  const [seekRequest, setSeekRequest] = useState<{ sec: number; n: number } | null>(
    initial.t === undefined ? null : { sec: initial.t, n: 1 },
  );

  const segments = useMemo(
    () => buildSectionSegments(episode.cards, episode.durationSec),
    [episode.cards, episode.durationSec],
  );
  const hasRail = segments.length > 0;
  const sheetMinHeight = hasRail ? Math.max(720, segments.length * 48) : 0;

  useEffect(() => {
    if (initial.view === 'transcript') setTimeout(scrollToPlayerStage, 300);
    const target = initial.view === 'lossless' && decodeURIComponent(window.location.hash.slice(1));
    if (target) {
      const tryScroll = () => document.getElementById(target)?.scrollIntoView({ block: 'start' });
      tryScroll();
      setTimeout(tryScroll, 100);
      setTimeout(tryScroll, 300);
    }
  }, [initial.view]);

  const pickView = (view: View) => {
    if (view === 'transcript') setTranscriptVisited(true);
    setViewType(view);
    setCardStartClip(undefined);
    writeUrl(view === 'summary' ? '' : `view=${view}`);
  };

  const pickCardMode = (on: boolean) => {
    setIsCardMode(on);
    setCardStartClip(undefined);
  };

  const goTranscript = () => {
    pickView('transcript');
    setTimeout(scrollToPlayerStage, 100);
  };

  const canPlay = !!episode.youtubeUrl && (episode.transcript?.length ?? 0) > 0;
  const playFrom = (time: string) => {
    const sec = episode.transcript?.find((l) => l.time === time)?.seconds ?? toSeconds(time);
    setSeekRequest((prevReq) => ({ sec, n: (prevReq?.n ?? 0) + 1 }));
    goTranscript();
    writeUrl(`t=${Number(sec.toFixed(1))}`);
  };
  const onSeekSection = canPlay ? playFrom : undefined;

  const handleSelectSection = (seg: SectionSegment) => {
    if (viewType === 'transcript' && canPlay) {
      playFrom(seg.time);
      return;
    }
    const targetId = `s-${seg.index}`;
    const jump = () => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (viewType === 'lossless' && !isCardMode && document.getElementById(targetId)) {
      jump();
      return;
    }
    setIsCardMode(false);
    setCardStartClip(undefined);
    setViewType('lossless');
    writeUrl(`view=lossless#${targetId}`);
    setTimeout(jump, 80);
    setTimeout(jump, 240);
  };

  return (
    <div className="nb-wrap">
      {/* 單集標題頁首 */}
      <header className={`nb-ephead${hasRail ? '' : ' nb-ephead-full'}`}>
        <div className="nb-meta-line">
          <span className="nb-ep-badge">第 {episode.episodeNumber} 回</span>
          <span>{formatMonthDay(episode.date)}</span>
          <span>{episode.guest ? `來賓 ${episode.guest}` : '一個人播出'}</span>
          {episode.youtubeUrl && (
            <a
              href={episode.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-ep-yt nb-ep-yt-desktop"
            >
              <YouTubeIcon size={16} />
              <span>YouTube 收聽</span>
            </a>
          )}
        </div>
        <h1 className="nb-ep-title">{renderBalancedHeading(episode.title)}</h1>
      </header>

      {/* 資料夾頁籤列＋圖卡切換 */}
      <div className={`nb-bar${hasRail ? '' : ' nb-bar-full'}`}>
        <nav className="nb-tabs" aria-label="這一回的內容">
          <button
            type="button"
            onClick={() => pickView('summary')}
            aria-pressed={viewType === 'summary'}
            className="nb-tab"
          >
            精簡總結
          </button>
          <button
            type="button"
            onClick={() => pickView('lossless')}
            aria-pressed={viewType === 'lossless'}
            className="nb-tab"
          >
            段落紀錄
          </button>
          {episode.clips.length > 0 && (
            <button
              type="button"
              onClick={() => pickView('clips')}
              aria-pressed={viewType === 'clips'}
              className="nb-tab"
            >
              精華
            </button>
          )}
          <button
            type="button"
            onClick={goTranscript}
            aria-pressed={viewType === 'transcript'}
            className="nb-tab"
          >
            逐字稿
          </button>
        </nav>

        {(viewType !== 'transcript' || episode.youtubeUrl) && (
          <div className="nb-bar-actions">
            {episode.youtubeUrl && (
              <a
                href={episode.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nb-bar-yt-mobile"
              >
                <YouTubeIcon size={16} />
                <span>YouTube 收聽</span>
              </a>
            )}
            {viewType !== 'transcript' && (
              <button
                type="button"
                onClick={() => pickCardMode(!isCardMode)}
                aria-pressed={isCardMode}
                className="nb-cardbtn"
              >
                圖卡
              </button>
            )}
          </div>
        )}
      </div>

      {/* 筆記本紙頁主體＋右緣自動書籤 */}
      <article
        className={`nb-sheet nb-sheet-body${hasRail ? '' : ' nb-sheet-full'}`}
        style={sheetMinHeight ? ({ '--sheet-mh': `${sheetMinHeight}px` } as CSSProperties) : undefined}
      >
        <SectionIndexRail
          segments={segments}
          episodeId={episode.id}
          sticky
          onSelect={handleSelectSection}
        />

        <MobileSectionIndex
          segments={segments}
          episodeId={episode.id}
          onSelect={handleSelectSection}
        />

        {transcriptVisited && (
          <TranscriptMode
            episode={episode}
            active={viewType === 'transcript'}
            onReturn={goTranscript}
            seekRequest={seekRequest}
          />
        )}

        {viewType === 'transcript' ? null : isCardMode ? (
          <CardMode
            key={viewType}
            episode={episode}
            view={viewType}
            startClip={cardStartClip}
            onSeekSection={onSeekSection}
          />
        ) : viewType === 'clips' ? (
          <ClipsMode
            episode={episode}
            onPlay={(clip) => playFrom(clip.start)}
            onCards={(index) => {
              setCardStartClip(index);
              setIsCardMode(true);
            }}
          />
        ) : (
          <TextMode
            episode={episode}
            isLossless={viewType === 'lossless'}
            onSeekSection={onSeekSection}
          />
        )}
      </article>

      {/* 上一回／下一回（左舊右新） */}
      <nav aria-label="前後回" className={`nb-pn${hasRail ? '' : ' nb-pn-full'}`}>
        {prev ? (
          <Link href={`/episodes/${prev.id}`} className="nb-pn-cell">
            <span className="nb-pn-label">上一回　第 {prev.episodeNumber} 回</span>
            <span>{renderBalancedHeading(prev.title)}</span>
          </Link>
        ) : (
          <div className="nb-pn-cell nb-pn-empty" aria-hidden="true" />
        )}

        {next ? (
          <Link href={`/episodes/${next.id}`} className="nb-pn-cell">
            <span className="nb-pn-label">下一回　第 {next.episodeNumber} 回</span>
            <span>{renderBalancedHeading(next.title)}</span>
          </Link>
        ) : (
          <div className="nb-pn-cell">
            <span className="nb-pn-label">下一回</span>
            <span>還沒收錄</span>
          </div>
        )}
      </nav>
    </div>
  );
}
