import 'server-only';

import fs from 'fs';
import path from 'path';
import { getAllEpisodeListItems } from './markdown';

const statsFilePath = path.join(process.cwd(), 'content', 'stats.json');

export interface EpisodeStatRecord {
  episode: number;
  episodeId: string;
  videoId: string;
  views: number;
  likes: number;
  comments: number;
  duration: number;
}

export interface StatsSnapshot {
  date: string;
  totalViews: number;
  totalLikes: number;
  episodeCount: number;
  byEpisode: Record<string, number>;
}

export interface YoutubeStatsFile {
  updatedAt: string;
  playlistId: string;
  source: string;
  episodes: EpisodeStatRecord[];
  snapshots: StatsSnapshot[];
}

export interface EnrichedEpisodeStat {
  episode: number;
  episodeId: string;
  title: string;
  date: string;
  guest: string;
  videoId: string;
  youtubeUrl: string;
  views: number;
  likes: number;
  comments: number;
  duration: number;
}

export interface StatsPageData {
  updatedAt: string;
  playlistId: string;
  episodes: EnrichedEpisodeStat[];
  snapshots: StatsSnapshot[];
}

export function getStatsPageData(): StatsPageData {
  if (!fs.existsSync(statsFilePath)) {
    return {
      updatedAt: '',
      playlistId: 'PLR2DEPLZ9lvFrj9JFZJtRgCSS1gJb3Dvd',
      episodes: [],
      snapshots: [],
    };
  }

  const raw = JSON.parse(fs.readFileSync(statsFilePath, 'utf8')) as YoutubeStatsFile;
  const episodeItems = getAllEpisodeListItems();
  const byNumber = new Map(episodeItems.map((ep) => [ep.episodeNumber, ep]));

  const episodes: EnrichedEpisodeStat[] = (raw.episodes ?? [])
    .map((rec) => {
      const meta = byNumber.get(rec.episode);
      const episodeId = meta?.id ?? rec.episodeId ?? `ep${String(rec.episode).padStart(2, '0')}`;
      return {
        episode: rec.episode,
        episodeId,
        title: meta?.title ?? `第 ${rec.episode} 回`,
        date: meta?.date ?? '',
        guest: meta?.guest ?? '',
        videoId: rec.videoId,
        youtubeUrl: meta?.youtubeUrl ?? `https://www.youtube.com/watch?v=${rec.videoId}`,
        views: rec.views,
        likes: rec.likes,
        comments: rec.comments,
        duration: rec.duration,
      };
    })
    .sort((a, b) => a.episode - b.episode);

  const snapshots = [...(raw.snapshots ?? [])].sort((a, b) => a.date.localeCompare(b.date));

  return {
    updatedAt: raw.updatedAt ?? '',
    playlistId: raw.playlistId ?? 'PLR2DEPLZ9lvFrj9JFZJtRgCSS1gJb3Dvd',
    episodes,
    snapshots,
  };
}
