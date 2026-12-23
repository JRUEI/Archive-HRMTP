'use client';

import { EpisodeData, EpisodeClip } from '@/lib/markdown';
import { HOST, clipLines, clipLength, shortName, extractYouTubeId } from '@/lib/clips';
import { Play, LayoutGrid } from 'lucide-react';

const nameColor = (speaker: string) => (speaker === HOST ? 'text-brand-purple' : 'text-amber-600 dark:text-amber-400');
const pill =
  'inline-flex items-center gap-1.5 min-h-11 px-sp-200 rounded-full text-sm font-bold border transition-colors bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700';

function ClipBlock({
  clip,
  episode,
  canPlay,
  onPlay,
  onCards,
}: {
  clip: EpisodeClip;
  episode: EpisodeData;
  canPlay: boolean;
  onPlay: () => void;
  onCards: () => void;
}) {
  const quoteLine = clipLines(clip, episode.transcript).find(l => l.isQuote);
  const speaker = quoteLine?.speaker ?? HOST;
  // 起、鋪、收寫在集數檔裡，落就是精華句（時間是它在逐字稿那一列）；照時間排，落自然夾在鋪、收中間
  const beats = [...clip.beats, { kind: '落', time: quoteLine?.time ?? clip.start, text: `「${clip.quote}」` }].sort((a, b) =>
    a.time.localeCompare(b.time),
  );

  return (
    <article className="grid gap-y-sp-100 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-x-sp-300 md:items-baseline">
      <div className="flex flex-wrap items-center gap-sp-100 text-sm text-zinc-500 dark:text-zinc-400">
        <span className="px-2.5 py-0.5 rounded-full bg-brand-purple/10 text-brand-purple font-bold tabular-nums">{clip.start}–{clip.end}</span>
        <span className="whitespace-nowrap">{clipLength(clip)}</span>
      </div>
      <div className="min-w-0">
      <h3 className="text-xl md:text-2xl leading-snug md:leading-snug text-balance font-bold text-zinc-900 dark:text-zinc-100">{clip.title}</h3>

      <ol className="mt-sp-200 flex flex-col gap-sp-075">
        {beats.map(beat => {
          const fall = beat.kind === '落';
          return (
            <li key={beat.kind} className="grid grid-cols-[1.5rem_3rem_minmax(0,1fr)] items-baseline gap-x-sp-075 text-base leading-[1.75]">
              <b className="text-brand-purple">{beat.kind}</b>
              <span className="text-sm tabular-nums text-zinc-500 dark:text-zinc-400">{beat.time}</span>
              <span className={fall ? 'font-bold text-zinc-900 dark:text-zinc-100' : 'text-zinc-700 dark:text-zinc-300'}>
                {beat.text}
                {fall && <span className={`ml-1.5 text-xs font-bold whitespace-nowrap ${nameColor(speaker)}`}>{shortName(speaker)}</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap gap-2">
        {canPlay && (
          <button type="button" onClick={onPlay} className={pill} title={`到逐字稿從 ${clip.start} 開始播`}>
            <Play size={15} aria-hidden="true" />
            播放
          </button>
        )}
        <button type="button" onClick={onCards} className={pill} title="切到圖卡，翻到這段的第一張">
          <LayoutGrid size={15} aria-hidden="true" />
          查看圖卡
        </button>
      </div>
      </div>
    </article>
  );
}

/** onPlay：切到逐字稿從片段開頭播；onCards：切到圖卡、停在第 index 段的第一張 */
export default function ClipsMode({
  episode,
  onPlay,
  onCards,
}: {
  episode: EpisodeData;
  onPlay: (clip: EpisodeClip) => void;
  onCards: (index: number) => void;
}) {
  const canPlay = extractYouTubeId(episode.youtubeUrl) !== null;
  return (
    <div className="w-full">
      <h2 className="text-xl font-bold text-brand-purple mb-sp-300">精華片段</h2>
      <div className="flex flex-col gap-sp-600 md:gap-sp-800">
        {episode.clips.map((clip, index) => (
          <ClipBlock
            key={clip.start}
            clip={clip}
            episode={episode}
            canPlay={canPlay}
            onPlay={() => onPlay(clip)}
            onCards={() => onCards(index)}
          />
        ))}
      </div>
    </div>
  );
}
