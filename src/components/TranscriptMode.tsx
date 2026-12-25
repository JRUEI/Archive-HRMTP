'use client';

import { useState, useRef, useEffect, useMemo, useCallback, type CSSProperties } from 'react';
import type { EpisodeData } from '@/lib/markdown';
import { HOST, extractYouTubeId, toSeconds } from '@/lib/clips';
import { readStoredString, useHydrated, writeStoredString } from '@/lib/client-state';
import {
  buildSubtitleRows,
  DEFAULT_SUBTITLE_STATE,
  parseSubtitleState,
  SUBTITLE_STORAGE_KEY,
  type SubtitleState,
} from '@/lib/subtitle';
import { Check, Search, X, FileText, Crosshair, Clock, RectangleHorizontal } from 'lucide-react';
import { useSpeakerTools, SpeakerPanel, MarkTags, MarkButtons, MarkMenu } from './SpeakerMarks';
import SubtitleOverlay from './SubtitleOverlay';
import SubtitleToolbar, { BAR_BTN, LABEL, SwitchTrack } from './SubtitleToolbar';

interface YTPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  getCurrentTime(): number;
  destroy(): void;
  unloadModule?(name: string): void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (elementId: string, options: object) => YTPlayer;
      PlayerState: { PLAYING: number };
    };
    onYouTubeIframeAPIReady: () => void;
  }
}

const GROUP_SIZE_KEY = 'harumatope_transcript_groupsize_v2';
const GROUP_CARD_KEY = 'harumatope_transcript_groupcard_v1';
const GROUP_TIME_KEY = 'harumatope_transcript_grouptime_v1';

/** 說話者配色：人名標牌與影片字幕共用。字幕疊在半透明黑底上，另用 globals.css 亮色變數 */
const VOICE = {
  host: {
    label: 'bg-[var(--nb-tab)] text-[var(--nb-accent-text)] border border-[var(--nb-rule)]',
    subtitle: 'var(--color-subtitle-host)',
  },
  guest: {
    label: 'bg-[var(--nb-paper-tint)] text-[var(--nb-guest-text)] border border-[var(--nb-rule)]',
    subtitle: 'var(--color-subtitle-guest)',
  },
};

export default function TranscriptMode({
  episode,
  active = true,
  onReturn,
  seekRequest,
}: {
  episode: EpisodeData;
  active?: boolean;
  onReturn?: () => void;
  seekRequest?: { sec: number; n: number } | null;
}) {
  const videoId = extractYouTubeId(episode.youtubeUrl);

  const [activeIndex, setActiveIndex] = useState<number>(() =>
    seekRequest ? (episode.transcript ?? []).findLastIndex((l) => l.seconds <= seekRequest.sec) : -1,
  );
  const playerReadyRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(seekRequest?.sec ?? null);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  const [groupSize, setGroupSize] = useState<number>(() => {
    try {
      const parsed = parseInt(window.localStorage.getItem(GROUP_SIZE_KEY) ?? '', 10);
      if (parsed >= 1 && parsed <= 5) return parsed;
    } catch {
      // 無痕模式或停用儲存時沿用預設
    }
    return 4;
  });

  const handleSetGroupSize = useCallback((num: number) => {
    setGroupSize(num);
    try {
      window.localStorage.setItem(GROUP_SIZE_KEY, String(num));
    } catch {
      // ignore
    }
  }, []);

  const hydrated = useHydrated();

  const [storedShowGroupCard, setStoredShowGroupCard] = useState(() => readStoredString(GROUP_CARD_KEY) !== '0');
  const showGroupCard = hydrated ? storedShowGroupCard : true;
  const handleGroupCardChange = (on: boolean) => {
    setStoredShowGroupCard(on);
    writeStoredString(GROUP_CARD_KEY, on ? '1' : '0');
  };

  const [storedShowTime, setStoredShowTime] = useState(() => readStoredString(GROUP_TIME_KEY) !== '0');
  const showTime = hydrated ? storedShowTime : true;
  const handleTimeChange = (on: boolean) => {
    setStoredShowTime(on);
    writeStoredString(GROUP_TIME_KEY, on ? '1' : '0');
  };

  const [storedSubtitle, setStoredSubtitle] = useState(() => parseSubtitleState(readStoredString(SUBTITLE_STORAGE_KEY)));
  const subtitle = hydrated ? storedSubtitle : DEFAULT_SUBTITLE_STATE;
  const handleSubtitleChange = (patch: Partial<SubtitleState>) => {
    const next = { ...subtitle, ...patch };
    setStoredSubtitle(next);
    writeStoredString(SUBTITLE_STORAGE_KEY, JSON.stringify(next));
  };

  const playerRef = useRef<YTPlayer | null>(null);
  const theaterRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [stageFull, setStageFull] = useState(false);
  useEffect(() => {
    const sync = () => setStageFull(!!theaterRef.current && document.fullscreenElement === theaterRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const [landscape, setLandscape] = useState<boolean>(false);
  useEffect(() => {
    if (!landscape) return;
    document.body.style.overflow = 'hidden';
    window.history.pushState({ landscape: true }, '');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLandscape(false);
    };
    const onPopState = () => setLandscape(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
      setTimeout(() => {
        if (window.history.state?.landscape && !document.querySelector('.stage-landscape')) window.history.back();
      }, 300);
    };
  }, [landscape]);

  const [exitSide, setExitSide] = useState<'left' | 'right' | null>(null);
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), 4000);
    return () => clearTimeout(timer);
  }, [hint]);
  useEffect(() => {
    if (!exitSide) return;
    const timer = setTimeout(() => setExitSide(null), 3000);
    return () => clearTimeout(timer);
  }, [exitSide]);

  const scrollToTheaterView = useCallback(() => {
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
        if (targetScrollY < minScrollY) targetScrollY = minScrollY;
      }
      window.scrollTo({ top: Math.max(0, targetScrollY), behavior: 'smooth' });
    } else if (playerEl) {
      playerEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const parsedLines = useMemo(() => {
    return (episode.transcript || []).map((line, idx) => ({
      ...line,
      index: idx,
    }));
  }, [episode.transcript]);

  // 每個段落開頭對應的逐字稿列索引（在抽屜無搜尋篩選時穿插段落小標）
  const sectionHeadingByLine = useMemo(() => {
    const map = new Map<number, string>();
    for (const card of episode.cards) {
      if (!card.time) continue;
      const startSec = toSeconds(card.time);
      const idx = parsedLines.findIndex((l) => l.seconds >= startSec - 0.5);
      if (idx >= 0 && !map.has(idx)) {
        map.set(idx, card.title);
      }
    }
    return map;
  }, [episode.cards, parsedLines]);

  const solo = useMemo(
    () => parsedLines.every((l) => l.speaker === '福嶋晴菜' || l.speaker === '工作人員'),
    [parsedLines],
  );

  const speakerTools = useSpeakerTools(episode.id, parsedLines, activeIndex);
  const shownLines = useMemo(
    () => (speakerTools.enabled ? parsedLines.map((l) => ({ ...l, speaker: speakerTools.speakers[l.index] })) : parsedLines),
    [parsedLines, speakerTools.enabled, speakerTools.speakers],
  );

  const subtitleRows = useMemo(() => buildSubtitleRows(shownLines), [shownLines]);
  const subtitleColor = (speaker: string) =>
    !subtitle.byVoice
      ? undefined
      : speaker === HOST
        ? VOICE.host.subtitle
        : speaker === episode.guest
          ? VOICE.guest.subtitle
          : undefined;

  const subtitleTags = episode.guest
    ? ([
        { name: HOST, color: subtitleColor(HOST) },
        { name: episode.guest, color: subtitleColor(episode.guest) },
      ] as const)
    : undefined;

  const timeCh = parsedLines.at(-1)?.time.length ?? 5;

  const currentGroupLines = useMemo(() => {
    if (shownLines.length === 0) return [];
    const offset = groupSize >= 2 ? 1 : 0;
    const baseIdx = Math.max(0, activeIndex >= 0 ? activeIndex - offset : 0);
    return shownLines.slice(baseIdx, baseIdx + groupSize);
  }, [shownLines, activeIndex, groupSize]);

  const findActiveIndex = useCallback(
    (time: number): number => {
      if (parsedLines.length === 0) return -1;
      let low = 0;
      let high = parsedLines.length - 1;
      let result = -1;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (parsedLines[mid].seconds <= time) {
          result = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      return result;
    },
    [parsedLines],
  );

  const findActiveIndexRef = useRef(findActiveIndex);
  useEffect(() => {
    findActiveIndexRef.current = findActiveIndex;
  }, [findActiveIndex]);

  const seekTo = useCallback((sec: number, targetIdx?: number) => {
    if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
      playerRef.current.seekTo(sec, true);
      if (typeof playerRef.current.playVideo === 'function') {
        playerRef.current.playVideo();
      }
    }
    if (typeof targetIdx === 'number') {
      setActiveIndex(targetIdx);
    }
  }, []);

  useEffect(() => {
    if (!seekRequest) return;
    if (playerReadyRef.current) {
      seekTo(seekRequest.sec, findActiveIndex(seekRequest.sec));
    } else {
      pendingSeekRef.current = seekRequest.sec;
    }
  }, [seekRequest, seekTo, findActiveIndex]);

  const seekBy = useCallback(
    (delta: number) => {
      const player = playerRef.current;
      if (typeof player?.getCurrentTime !== 'function') return;
      const sec = Math.max(0, player.getCurrentTime() + delta);
      player.seekTo(sec, true);
      setActiveIndex(findActiveIndex(sec));
    },
    [findActiveIndex],
  );

  const scrollToActive = useCallback(() => {
    if (activeIndex < 0) return;
    const targetEl = lineRefs.current[activeIndex];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex]);

  const startProgressLoop = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
        const time = playerRef.current.getCurrentTime();
        if (typeof time === 'number') {
          const idx = findActiveIndexRef.current(time);
          if (idx !== -1) {
            setActiveIndex((prev) => (prev !== idx ? idx : prev));
          }
        }
      }
    }, 200);
  }, []);

  const startProgressLoopRef = useRef(startProgressLoop);
  useEffect(() => {
    startProgressLoopRef.current = startProgressLoop;
  }, [startProgressLoop]);

  useEffect(() => {
    if (!autoScroll || activeIndex < 0 || !isDrawerOpen) return;
    const targetEl = lineRefs.current[activeIndex];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex, autoScroll, isDrawerOpen]);

  useEffect(() => {
    if (isDrawerOpen && activeIndex >= 0) {
      const timer = setTimeout(() => {
        const targetEl = lineRefs.current[activeIndex];
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isDrawerOpen, activeIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDrawerOpen) {
        setIsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen]);

  useEffect(() => {
    if (!videoId) return;

    let isMounted = true;

    function closeNativeCaptions() {
      try {
        playerRef.current?.unloadModule?.('captions');
      } catch {
        // ignore
      }
    }

    function initPlayer() {
      if (!window.YT || !window.YT.Player) return;
      if (playerRef.current) return;

      const container = document.getElementById('transcript-yt-player');
      if (!container) return;

      try {
        playerRef.current = new window.YT.Player('transcript-yt-player', {
          videoId,
          playerVars: {
            playsinline: 1,
            modestbranding: 1,
            rel: 0,
            enablejsapi: 1,
            cc_load_policy: 0,
            iv_load_policy: 3,
            fs: 0,
          },
          events: {
            onReady: () => {
              if (!isMounted) return;
              closeNativeCaptions();
              playerReadyRef.current = true;
              const start = pendingSeekRef.current;
              if (start !== null) {
                pendingSeekRef.current = null;
                playerRef.current?.seekTo(start, true);
                playerRef.current?.playVideo();
              }
              startProgressLoopRef.current();
            },
            onStateChange: (event: { data: number }) => {
              if (!isMounted) return;
              if (event.data === window.YT?.PlayerState.PLAYING) {
                closeNativeCaptions();
                startProgressLoopRef.current();
              }
            },
          },
        });
      } catch (err) {
        console.error('Failed to initialize YouTube player:', err);
      }
    }

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      const existingScript = document.getElementById('youtube-iframe-api');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
      }

      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prevCallback) prevCallback();
        if (isMounted) initPlayer();
      };
    }

    return () => {
      isMounted = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      playerReadyRef.current = false;
    };
  }, [videoId]);

  if (!episode.transcript || episode.transcript.length === 0) {
    if (!active) return null;
    return (
      <div className="w-full border-2 border-[var(--nb-rule)] bg-[var(--nb-paper-alt)] p-8 flex items-center justify-center min-h-[240px]">
        <p className="text-[var(--nb-sub)] text-[length:var(--fs-body)]">目前此集數尚未提供逐字稿。</p>
      </div>
    );
  }

  const filteredLines = shownLines.filter((line) => {
    if (!searchKeyword.trim()) return true;
    const kw = searchKeyword.toLowerCase();
    return line.text.toLowerCase().includes(kw) || line.speaker.toLowerCase().includes(kw);
  });

  return (
    <>
      <div className={active ? 'w-full' : 'hidden'}>
        <div className="flex flex-col gap-5">
          {/* 1. YouTube 播放器與筆記本控制列 */}
          {videoId && (
            <div className="flex flex-col gap-3">
              <div
                id="transcript-player-stage"
                ref={theaterRef}
                className={`@container scroll-mt-6 relative w-full aspect-video bg-black overflow-hidden border-2 border-[var(--nb-ink)] [&:fullscreen]:border-0 [&_iframe]:[clip-path:inset(0_round_1px)] ${landscape ? 'stage-landscape' : ''}`}
              >
                <div id="transcript-yt-player" className="w-full h-full"></div>
                {(subtitle.on || stageFull || landscape) && (
                  <SubtitleOverlay
                    playerRef={playerRef}
                    rows={subtitleRows}
                    style={subtitle.cur}
                    offsetMs={subtitle.offset}
                    colorOf={subtitleColor}
                    tags={subtitle.nameTag ? subtitleTags : undefined}
                  />
                )}
                {landscape && (
                  <>
                    {(['left', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onPointerDown={(e) => (swipeFrom.current = { x: e.clientX, y: e.clientY })}
                        onPointerUp={(e) => {
                          const from = swipeFrom.current;
                          swipeFrom.current = null;
                          const moved = from ? Math.hypot(e.clientX - from.x, e.clientY - from.y) : 0;
                          if (moved >= 40) {
                            swiped.current = true;
                            setLandscape(false);
                          } else if (from) {
                            setExitSide(side);
                          }
                        }}
                        onClick={() => {
                          if (swiped.current) swiped.current = false;
                          else setExitSide(side);
                        }}
                        aria-label="顯示退出鈕"
                        className={`landscape-edge absolute top-[20%] bottom-[40%] z-10 touch-none focus:outline-none ${side === 'left' ? 'left-0' : 'right-0'}`}
                      />
                    ))}
                    {hint && (
                      <p className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 whitespace-nowrap bg-black/75 px-4 py-1.5 text-[length:var(--fs-meta)] text-white">
                        輕點影片兩側邊緣顯示退出鈕，或於邊緣向內滑動退出
                      </p>
                    )}
                    {exitSide && (
                      <button
                        type="button"
                        onClick={() => setLandscape(false)}
                        aria-label="退出橫向放大"
                        style={{ [exitSide]: 'max(calc(var(--bar) * 1.5 - 1.375rem), 0.5rem)' }}
                        className="absolute top-1/2 z-20 inline-flex size-11 -translate-y-1/2 items-center justify-center bg-black/75 text-white border border-white/40 cursor-pointer"
                      >
                        <X size={20} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </div>

              <SubtitleToolbar
                state={subtitle}
                stageRef={theaterRef}
                isFullscreen={stageFull}
                onChange={handleSubtitleChange}
                groupOn={showGroupCard}
                onGroupChange={handleGroupCardChange}
                onSkip={seekBy}
              >
                <button
                  type="button"
                  onClick={scrollToTheaterView}
                  aria-label="畫面定位"
                  className={BAR_BTN}
                >
                  <Crosshair size={18} aria-hidden="true" className="shrink-0" />
                  <span className={LABEL}>定位</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(true)}
                  aria-label={`完整字幕（${parsedLines.length} 句）`}
                  className={BAR_BTN}
                >
                  <Search size={18} aria-hidden="true" className="shrink-0" />
                  <span className={LABEL}>完整字幕</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLandscape(true);
                    setExitSide('right');
                    setHint(true);
                  }}
                  aria-label="橫向放大"
                  className={`${BAR_BTN} pointer-fine:hidden`}
                >
                  <RectangleHorizontal size={18} aria-hidden="true" className="shrink-0" />
                  <span className={LABEL}>橫向放大</span>
                </button>
              </SubtitleToolbar>

              <MarkButtons tools={speakerTools} />
            </div>
          )}

          {/* 2. 影片正下方「即時字幕群」 */}
          {showGroupCard && currentGroupLines.length > 0 && (
            <div
              id="transcript-subtitle-group"
              className="border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] flex flex-col"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b-2 border-[var(--nb-rule)] bg-[var(--nb-paper-alt)]">
                <span className="flex items-center gap-2 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)]">
                  <span aria-hidden="true" className="size-2.5 bg-[var(--nb-lime)] border border-[var(--nb-ink)] shrink-0" />
                  <span>即時字幕群</span>
                  <span className="hidden sm:inline text-[var(--nb-sub)] font-bold">（{groupSize} 句同步）</span>
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showTime}
                    aria-label="顯示每句時間"
                    onClick={() => handleTimeChange(!showTime)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer"
                  >
                    <Clock size={16} aria-hidden="true" />
                    <span className="hidden sm:inline">時間</span>
                    <SwitchTrack on={showTime} />
                  </button>

                  <div className="inline-flex border-2 border-[var(--nb-rule)] bg-[var(--nb-paper)]" role="group" aria-label="即時字幕群顯示句數">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        aria-pressed={groupSize === num}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetGroupSize(num);
                        }}
                        className={`min-h-11 min-w-10 px-2 text-[length:var(--fs-meta)] font-extrabold tabular-nums cursor-pointer ${
                          groupSize === num
                            ? 'bg-[var(--nb-lime)] text-[var(--nb-on-lime)]'
                            : 'text-[var(--nb-sub)]'
                        }`}
                      >
                        {num}句
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--nb-rule)] flex flex-col">
                {currentGroupLines.map((line) => {
                  const isHost = line.speaker === '福嶋晴菜';
                  const hideName = solo && isHost;

                  return (
                    <button
                      key={line.index}
                      type="button"
                      onClick={() => seekTo(line.seconds, line.index)}
                      onContextMenu={(e) => speakerTools.openMenu(e, line.index)}
                      aria-label={`跳至 ${line.time}：${line.text}`}
                      className={`w-full min-h-11 text-left py-3 px-4 grid sm:grid-cols-[auto_minmax(0,1fr)] items-start ${showTime ? 'sm:gap-x-4' : ''} cursor-pointer`}
                    >
                      <span className="sm:col-start-2 flex flex-wrap items-center gap-2 mb-1 empty:hidden">
                        {showTime && (
                          <span className="sm:hidden text-[length:var(--fs-meta)] font-bold tabular-nums text-[var(--nb-sub)]">
                            {line.time}
                          </span>
                        )}
                        {!hideName && (
                          <span className={`font-extrabold text-[length:var(--fs-meta)] px-2 py-0.5 ${isHost ? VOICE.host.label : VOICE.guest.label}`}>
                            {line.speaker}
                          </span>
                        )}
                        <MarkTags tools={speakerTools} i={line.index} />
                      </span>

                      <span
                        className={
                          showTime
                            ? 'hidden sm:inline-block sm:col-start-1 sm:w-(--time-w) sm:shrink-0 sm:pt-0.5 text-[length:var(--fs-meta)] font-bold tabular-nums text-[var(--nb-sub)]'
                            : 'sr-only'
                        }
                        style={{ '--time-w': `${Math.max(timeCh + 1, 6)}ch` } as CSSProperties}
                      >
                        {line.time}
                      </span>

                      <span className="sm:col-start-2 min-w-0 text-[length:var(--fs-body)] leading-relaxed font-medium text-[var(--nb-ink)]">
                        {line.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. 若無影片連結（純逐字稿），直接提供開啟完整逐字稿按鈕 */}
          {!videoId && (
            <div>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="nb-btn"
              >
                <Search size={18} aria-hidden="true" />
                <span>展開完整字幕（{parsedLines.length} 句）</span>
              </button>
            </div>
          )}

          <MarkMenu tools={speakerTools} />
          <SpeakerPanel
            tools={speakerTools}
            lines={parsedLines}
            onSeek={(i) => seekTo(parsedLines[i].seconds, i)}
            onFix={(i) => {
              seekTo(parsedLines[i].seconds, i);
              setIsDrawerOpen(true);
            }}
          />
        </div>

        {/* 側邊抽屜 Backdrop 遮罩 */}
        {isDrawerOpen && (
          <div
            onClick={() => setIsDrawerOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 bg-black/60 z-50"
          />
        )}

        {/* 側邊滑動完整逐字稿抽屜 */}
        <aside
          inert={!isDrawerOpen}
          aria-label="完整逐字稿列表"
          className={`fixed top-0 right-0 h-full w-full sm:w-[520px] md:w-[580px] bg-[var(--nb-paper)] text-[var(--nb-ink)] border-l-2 border-[var(--nb-ink)] z-50 flex flex-col transition-transform duration-300 ease-out ${
            isDrawerOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* 抽屜頂部列 */}
          <div className="px-4 py-3 border-b-2 border-[var(--nb-rule)] bg-[var(--nb-paper-alt)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="text-[length:var(--fs-sub)] font-black text-[var(--nb-ink)] truncate">
                完整逐字稿
              </h2>
              <span className="text-[length:var(--fs-meta)] font-bold tabular-nums text-[var(--nb-sub)] whitespace-nowrap">
                {parsedLines.length} 句
              </span>
            </div>

            <div className="flex items-center gap-2 whitespace-nowrap">
              <button
                type="button"
                onClick={scrollToActive}
                disabled={activeIndex < 0}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] text-[length:var(--fs-meta)] font-extrabold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Crosshair size={16} aria-hidden="true" />
                <span>定位當前句</span>
              </button>

              <label className="inline-flex min-h-11 items-center gap-2 px-2 text-[length:var(--fs-meta)] font-bold text-[var(--nb-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`inline-flex size-5 shrink-0 items-center justify-center border-2 ${
                    autoScroll
                      ? 'border-[var(--nb-ink)] bg-[var(--nb-lime)] text-[var(--nb-on-lime)]'
                      : 'border-[var(--nb-ink)] bg-[var(--nb-paper)]'
                  }`}
                >
                  {autoScroll && <Check size={14} strokeWidth={3.5} />}
                </span>
                <span>跟隨播放</span>
              </label>

              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                aria-label="關閉完整逐字稿"
                className="inline-flex size-11 items-center justify-center border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[var(--nb-ink)] cursor-pointer"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 抽屜搜尋框 */}
          <div className="p-4 border-b-2 border-[var(--nb-rule)] bg-[var(--nb-paper-alt)]">
            <div className="relative">
              <input
                type="search"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                aria-label="搜尋逐字稿關鍵字"
                placeholder="搜尋逐字稿關鍵字（如：素麵、三河腔）"
                className="nb-input pr-12 [&::-webkit-search-cancel-button]:appearance-none"
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword('')}
                  aria-label="清除逐字稿搜尋"
                  className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex size-11 items-center justify-center text-[var(--nb-ink)] cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>
            {searchKeyword && (
              <div className="mt-2 text-[length:var(--fs-meta)] text-[var(--nb-sub)] flex items-center justify-between gap-2">
                <span>找到 {filteredLines.length} 句包含「{searchKeyword}」</span>
                <button
                  type="button"
                  onClick={() => setSearchKeyword('')}
                  className="min-h-11 px-2 font-extrabold text-[var(--nb-ink)] underline underline-offset-4 cursor-pointer"
                >
                  清除篩選
                </button>
              </div>
            )}
          </div>

          {/* 抽屜內滾動逐字稿列表 */}
          <div className="flex-1 overflow-y-auto px-4 pb-24">
            {filteredLines.map((line) => {
              const isHost = line.speaker === '福嶋晴菜';
              const hideName = solo && isHost && !speakerTools.enabled;
              const offset = groupSize >= 2 ? 1 : 0;
              const startGroupIdx = Math.max(0, activeIndex - offset);
              const isActive = activeIndex >= 0 && line.index >= startGroupIdx && line.index < startGroupIdx + groupSize;
              const secHeading = !searchKeyword.trim() ? sectionHeadingByLine.get(line.index) : undefined;

              return (
                <div key={line.index}>
                  {secHeading && (
                    <h3 className="text-[length:var(--fs-h3)] font-black text-[var(--nb-ink)] pt-6 pb-2 border-b-2 border-[var(--nb-rule)]">
                      {secHeading}
                    </h3>
                  )}
                  <button
                    type="button"
                    ref={(el) => {
                      lineRefs.current[line.index] = el;
                    }}
                    onClick={() => seekTo(line.seconds, line.index)}
                    onContextMenu={(e) => speakerTools.openMenu(e, line.index)}
                    className={`w-full text-left flex items-start gap-3 py-3 px-2.5 border-b border-[var(--nb-rule)] cursor-pointer ${
                      isActive
                        ? 'bg-[var(--nb-lime-tint)] border-l-4 border-l-[var(--nb-lime)]'
                        : ''
                    }`}
                  >
                    <span
                      className={`shrink-0 inline-flex items-center justify-center min-w-[3.4rem] py-0.5 text-[length:var(--fs-meta)] font-bold tabular-nums ${
                        isActive
                          ? 'bg-[var(--nb-lime)] text-[var(--nb-on-lime)] px-1.5 font-extrabold'
                          : 'text-[var(--nb-sub)]'
                      }`}
                    >
                      {line.time}
                    </span>

                    <span className="flex-1 min-w-0 block">
                      <span className="flex flex-wrap items-center gap-2 mb-1 empty:hidden">
                        {!hideName && (
                          <span
                            {...(speakerTools.enabled && {
                              role: 'button',
                              onClick: (e: React.MouseEvent) => {
                                e.stopPropagation();
                                speakerTools.cycle(line.index);
                              },
                            })}
                            className={`font-extrabold text-[length:var(--fs-meta)] px-2 py-0.5 ${
                              isHost ? VOICE.host.label : VOICE.guest.label
                            } ${speakerTools.enabled ? 'cursor-pointer border-dashed' : ''}`}
                          >
                            {line.speaker}
                          </span>
                        )}
                        <MarkTags tools={speakerTools} i={line.index} />
                      </span>
                      <span
                        className={`block text-[length:var(--fs-body)] leading-relaxed ${
                          isActive ? 'font-bold text-[var(--nb-ink)]' : 'text-[var(--nb-ink)]'
                        }`}
                      >
                        {searchKeyword ? highlightText(line.text, searchKeyword) : line.text}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })}

            {filteredLines.length === 0 && (
              <p className="py-12 text-center text-[length:var(--fs-body)] text-[var(--nb-sub)]">
                沒有找到符合「{searchKeyword}」的逐字稿內容。
              </p>
            )}
          </div>

          {activeIndex >= 0 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
              <button
                type="button"
                onClick={scrollToActive}
                className="nb-btn nb-btn-lime border-2 border-[var(--nb-ink)] text-[length:var(--fs-meta)]"
              >
                <Crosshair size={16} aria-hidden="true" />
                <span>定位至播放句 ({parsedLines[activeIndex]?.time || '00:00'})</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* 在別的分頁時浮在右下角：顯示目前播到哪，按下去切回逐字稿 */}
      {!active && (
        <button
          type="button"
          onClick={onReturn}
          className="fixed bottom-5 right-4 sm:right-5 z-40 nb-btn nb-btn-lime border-2 border-[var(--nb-ink)] text-[length:var(--fs-meta)]"
          aria-label="回到逐字稿與播放器"
        >
          <FileText size={16} aria-hidden="true" className="shrink-0" />
          {activeIndex >= 0 && (
            <span className="tabular-nums">{parsedLines[activeIndex]?.time}</span>
          )}
          <span>回逐字稿</span>
        </button>
      )}
    </>
  );
}

function highlightText(text: string, keyword: string) {
  if (!keyword.trim()) return text;
  const parts = text.split(new RegExp(`(${keyword.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === keyword.toLowerCase() ? (
      <mark key={i} className="nb-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
