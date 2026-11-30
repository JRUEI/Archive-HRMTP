'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { EpisodeData } from '@/lib/markdown';
import { toSeconds } from '@/lib/clips';
import { useHydrated } from '@/lib/client-state';
import dynamic from 'next/dynamic';
import TextMode from './TextMode';
import ClipsMode from './ClipsMode';

const CardMode = dynamic(() => import('./CardMode'), { 
  ssr: false, 
  loading: () => <div className="w-full h-[500px] flex items-center justify-center text-zinc-500">載入中...</div> 
});
import { LayoutGrid, AlignLeft } from 'lucide-react';

import TranscriptMode from './TranscriptMode';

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

// 畫面視角定位：底部對齊字幕群底下 10px，剛好露出上方影片時間軸（免手動滑動滾輪）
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
        const navbarHeight = 64;
        const minScrollY = playerTop - navbarHeight - 16;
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

export default function EpisodeViewer({ episode, prev, next }: {
  episode: EpisodeData;
  /** 上一回（較舊）／下一回（較新），沒有就不顯示 */
  prev?: EpisodeNavItem;
  next?: EpisodeNavItem;
}) {
  // 開頁時照網址決定分頁；伺服器端一律是精簡總結，hydration 完才換成網址的狀態，兩邊畫面才對得上
  const hydrated = useHydrated();
  const [initial] = useState(() => readUrlState(episode));
  const [viewState, setViewType] = useState<View>(initial.view);
  const viewType: View = hydrated ? viewState : 'summary';
  const [isCardMode, setIsCardMode] = useState(false);
  // 精華分頁的「查看圖卡」帶過去的起點；自己點分頁或切圖卡／文字就清掉，下次進去從頭
  const [cardStartClip, setCardStartClip] = useState<number>();
  // 逐字稿看過一次就不卸載，切去別的分頁只是藏起來：卸載會連 YouTube 播放器一起銷毀，回來就從 0 開始
  const [visited, setTranscriptVisited] = useState(initial.view === 'transcript');
  const transcriptVisited = hydrated && visited;
  // 精華「播放」、段落時間碼 → 切到逐字稿、跳到那一秒開播。n 遞增，同一處連點也會再跳一次
  const [seekRequest, setSeekRequest] = useState<{ sec: number; n: number } | null>(
    initial.t === undefined ? null : { sec: initial.t, n: 1 },
  );

  // 從網址直接進逐字稿：等播放器長出來再把畫面捲過去，跟點分頁進來的位置一樣
  useEffect(() => {
    if (initial.view === 'transcript') setTimeout(scrollToPlayerStage, 300);
    // 首頁搜尋的段落結果（?view=lossless#s-N）：伺服器端 render 的是精簡總結，瀏覽器自己的錨點捲動找不到段落，等段落長出來再捲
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

  // 從 mm:ss 那一列的確切時間（可到 0.1 秒）開播；從整秒開始會先閃一下上一列
  const canPlay = !!episode.youtubeUrl && (episode.transcript?.length ?? 0) > 0;
  const playFrom = (time: string) => {
    const sec = episode.transcript?.find(l => l.time === time)?.seconds ?? toSeconds(time);
    setSeekRequest(prev => ({ sec, n: (prev?.n ?? 0) + 1 }));
    goTranscript();
    writeUrl(`t=${Number(sec.toFixed(1))}`);
  };
  const onSeekSection = canPlay ? playFrom : undefined;

  return (
    <div className="mx-auto pt-4 sm:pt-5 pb-10 px-4 transition-all duration-300 max-w-4xl">
      {/* Header */}
      <header className="mb-5 sm:mb-6 flex flex-col items-center w-full">
        <div className="flex flex-wrap justify-center gap-3 mb-3.5 sm:mb-4">
          <span className="px-6 py-2 bg-brand-purple/10 dark:bg-zinc-800 text-brand-purple rounded-full text-lg font-bold tracking-wider">
            第 {episode.episodeNumber} 回
          </span>
          <span className={`px-6 py-2 rounded-full text-lg font-bold tracking-wider shadow-sm ${episode.guest ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300'}`}>
            {episode.guest ? `來賓：${episode.guest}` : '個人回'}
          </span>
        </div>
        <h1 className="text-3xl md:text-4xl font-bold mb-3.5 sm:mb-4 text-center leading-tight">{episode.title}</h1>
        
        <div className="w-full max-w-2xl flex items-center justify-center gap-4">
          {/* 左側漸層線條 */}
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-brand-purple/50"></div>
          {/* 日期 (置中) */}
          <p className="text-zinc-500 dark:text-zinc-400 text-sm font-medium whitespace-nowrap tracking-wider">
            {episode.date} 配信
          </p>
          {/* 右側漸層線條 */}
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-brand-purple/50"></div>
        </div>
      </header>

      {/* Toolbar Area */}
      <div className="w-full flex flex-col lg:flex-row gap-4 mb-6">
        {/* YouTube Link */}
        {episode.youtubeUrl && (
          <div className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:px-5 flex items-center justify-between shadow-sm transition-colors">
            <div className="flex items-center gap-3">
              <div className="bg-red-500/10 text-red-500 p-2.5 rounded-full flex-shrink-0">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                </svg>
              </div>
              <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100 whitespace-nowrap">官方 YouTube 收聽</h3>
            </div>
            <a 
              href={episode.youtubeUrl} 
              target="_blank" 
              rel="noopener noreferrer"
              className="px-4 py-2 bg-red-100 dark:bg-red-500/20 hover:bg-red-200 dark:hover:bg-red-500/30 text-red-700 dark:text-red-400 font-bold rounded-xl transition-colors text-sm whitespace-nowrap ml-2 flex-shrink-0 shadow-sm border border-red-200 dark:border-red-500/30"
            >
              前往
            </a>
          </div>
        )}

        {/* Control Panel */}
        <div className="flex-1 lg:flex-none relative z-10 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:px-5 flex flex-col sm:flex-row justify-between items-center gap-2 lg:gap-3 shadow-sm overflow-x-auto">
          
          {/* Content Toggle */}
          <div className="flex w-full sm:w-auto bg-zinc-100 dark:bg-zinc-950 p-1.5 rounded-xl shrink-0 min-w-min">
            <button
              onClick={() => pickView('summary')}
              aria-pressed={viewType === 'summary'}
              className={`flex-1 sm:flex-none px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${viewType === 'summary' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm border-transparent dark:border-zinc-700/50' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
            >
              精簡總結
            </button>
            <button
              onClick={() => pickView('lossless')}
              aria-pressed={viewType === 'lossless'}
              className={`flex-1 sm:flex-none px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${viewType === 'lossless' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm border-transparent dark:border-zinc-700/50' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
            >
              段落紀錄
            </button>
            {episode.clips.length > 0 && (
              <button
                onClick={() => pickView('clips')}
                aria-pressed={viewType === 'clips'}
                className={`flex-1 sm:flex-none px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${viewType === 'clips' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm border-transparent dark:border-zinc-700/50' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
              >
                精華
              </button>
            )}
            <button
              onClick={goTranscript}
              aria-pressed={viewType === 'transcript'}
              className={`flex-1 sm:flex-none px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${viewType === 'transcript' ? 'bg-[#ebdfff] dark:bg-brand-purple/20 text-brand-purple shadow-sm border-transparent dark:border-brand-purple/20' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
            >
              逐字稿
            </button>
          </div>

          {/* 圖卡／文字切換；逐字稿自己有影片下方的工具列，這裡不放 */}
          {viewType !== 'transcript' && (
            <div className="flex w-full sm:w-auto bg-zinc-100 dark:bg-zinc-950 p-1.5 rounded-xl shrink-0 min-w-min">
              <button
                onClick={() => pickCardMode(true)}
                aria-pressed={isCardMode}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${isCardMode ? 'bg-[#ebdfff] dark:bg-brand-purple/20 text-brand-purple shadow-sm border-transparent dark:border-brand-purple/20' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
              >
                <LayoutGrid size={18} strokeWidth={2.5} className="shrink-0" />
                <span className="whitespace-nowrap">圖卡</span>
              </button>
              <button
                onClick={() => pickCardMode(false)}
                aria-pressed={!isCardMode}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 lg:px-3 py-2 rounded-lg font-bold transition-all text-sm border ${!isCardMode ? 'bg-[#ebdfff] dark:bg-brand-purple/20 text-brand-purple shadow-sm border-transparent dark:border-brand-purple/20' : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'}`}
              >
                <AlignLeft size={18} strokeWidth={2.5} className="shrink-0" />
                <span className="whitespace-nowrap">文字</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Content Area */}
      <div className="w-full flex justify-center">
        {transcriptVisited && (
          <TranscriptMode
            episode={episode}
            active={viewType === 'transcript'}
            onReturn={goTranscript}
            seekRequest={seekRequest}
          />
        )}
        {viewType === 'transcript' ? null : isCardMode ? (
          <CardMode key={viewType} episode={episode} view={viewType} startClip={cardStartClip} onSeekSection={onSeekSection} />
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
          <TextMode episode={episode} isLossless={viewType === 'lossless'} onSeekSection={onSeekSection} />
        )}
      </div>

      {/* 上一回／下一回：左舊右新，跟首頁由新到舊的順序無關，照時間軸由左往右讀 */}
      {(prev || next) && (
        <nav aria-label="其他集數" className="mt-12 grid grid-cols-2 gap-3 sm:gap-4">
          {[prev, next].map((ep, i) => ep ? (
            <Link
              key={ep.id}
              href={`/episodes/${ep.id}`}
              className={`group block min-w-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 transition-all hover:border-brand-green/30 hover:shadow-md ${i === 1 ? 'col-start-2 text-right' : ''}`}
            >
              <span className="block text-xs font-bold tracking-wider text-zinc-500 dark:text-zinc-400">
                {i === 0 ? `← 上一回・第 ${ep.episodeNumber} 回` : `第 ${ep.episodeNumber} 回・下一回 →`}
              </span>
              <span className="mt-1.5 block text-sm sm:text-base font-bold leading-snug text-zinc-900 dark:text-zinc-100 line-clamp-2 transition-colors group-hover:text-brand-green">
                {ep.title}
              </span>
            </Link>
          ) : null)}
        </nav>
      )}
    </div>
  );
}
