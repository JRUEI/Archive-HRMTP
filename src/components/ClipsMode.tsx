'use client';

import type { EpisodeData, EpisodeClip } from '@/lib/markdown';
import { HOST, clipLines, clipLength, shortName, extractYouTubeId } from '@/lib/clips';
import { Play, LayoutGrid } from 'lucide-react';
import { renderBalancedHeading, renderNotebookText } from './NotebookRichText';

const nameColor = (speaker: string) =>
  speaker === HOST ? 'text-[var(--nb-accent-text)]' : 'text-[var(--nb-guest-text)]';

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
  const quoteLine = clipLines(clip, episode.transcript).find((l) => l.isQuote);
  const speaker = quoteLine?.speaker ?? HOST;
  const beats = [
    ...clip.beats,
    { kind: '落', time: quoteLine?.time ?? clip.start, text: `「${clip.quote}」` },
  ].sort((a, b) => a.time.localeCompare(b.time));

  return (
    <article className="nb-clip">
      <div className="nb-clip-meta">
        <span className="nb-tm-line">
          {clip.start}–{clip.end}
        </span>
        <span className="text-[length:var(--fs-meta)] font-bold text-[var(--nb-sub)]">
          {clipLength(clip)}
        </span>
        {episode.guest && (
          <span className={`text-[length:var(--fs-meta)] font-extrabold ${nameColor(speaker)}`}>
            {shortName(speaker)}
          </span>
        )}
      </div>

      <blockquote className="nb-clip-quote">{clip.quote}</blockquote>

      <h3 className="nb-clip-h3">{renderBalancedHeading(clip.title)}</h3>

      <ol className="nb-clip-beats">
        {beats.map((beat) => {
          const fall = beat.kind === '落';
          return (
            <li key={beat.kind} className="nb-clip-beat">
              <b className="nb-clip-kind">{beat.kind}</b>
              <span className="nb-clip-btime">{beat.time}</span>
              <span className={fall ? 'font-extrabold text-[var(--nb-ink)]' : 'text-[var(--nb-ink)]'}>
                {renderNotebookText(beat.text)}
                {fall && (
                  <span className={`ml-2 text-[length:var(--fs-meta)] font-extrabold whitespace-nowrap ${nameColor(speaker)}`}>
                    {shortName(speaker)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-wrap gap-3">
        {canPlay && (
          <button
            type="button"
            onClick={onPlay}
            aria-label={`到逐字稿從 ${clip.start} 開始播放「${clip.title}」`}
            className="nb-btn nb-btn-sm"
          >
            <Play size={16} aria-hidden="true" />
            <span>播放</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCards}
          aria-label={`切換圖卡並翻到「${clip.title}」`}
          className="nb-btn nb-btn-outline nb-btn-sm"
        >
          <LayoutGrid size={16} aria-hidden="true" />
          <span>查看圖卡</span>
        </button>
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
  if (!episode.clips.length) {
    return <p className="text-[length:var(--fs-body)] text-[var(--nb-sub)]">目前尚未收錄精華片段。</p>;
  }
  return (
    <div>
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
  );
}
