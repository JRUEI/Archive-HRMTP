import 'server-only';

import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { toSeconds } from './clips';
import { buildSectionSegments, computeEpisodeDurationSec, type SectionSegment } from './notebook';

const episodesDirectory = path.join(process.cwd(), 'content', 'episodes');

export type EpisodeSummary = string[];

export interface EpisodeCard {
  tag: string;
  title: string;
  /** 標題開頭的 [mm:ss]：這一段在逐字稿裡開始的位置 */
  time?: string;
  content: string[];
}

export interface TranscriptLine {
  /** 顯示與跳轉用的整秒 mm:ss，不帶小數 */
  time: string;
  /** 檔案裡的時間（可到 0.1 秒），字幕疊層與播放同步看這個 */
  seconds: number;
  speaker: string;
  text: string;
}

// 精華片段的一拍：起、鋪、收寫在集數檔裡；落就是精華句，時間取它在逐字稿的那一列，不另外寫
export interface ClipBeat {
  kind: string;
  time: string;
  text: string;
}

// 精華片段：起訖是逐字稿的列（迄＝下一列開始的時間），對話照時段從逐字稿切，不另外寫
export interface EpisodeClip {
  start: string;
  end: string;
  title: string;
  quote: string;
  beats: ClipBeat[];
}

export interface EpisodeData {
  id: string;
  title: string;
  date: string;
  episodeNumber: number;
  durationSec: number;
  summary: EpisodeSummary;
  cards: EpisodeCard[];
  clips: EpisodeClip[];
  transcript?: TranscriptLine[];
  youtubeUrl?: string;
  guest?: string;
}

export interface EpisodeListItem {
  id: string;
  title: string;
  date: string;
  episodeNumber: number;
  durationSec: number;
  summary: string;
  guest?: string;
  youtubeUrl?: string;
  // 首頁跨集搜尋與書籤索引：總結各行（去掉 **）＋段落時間與分類，陣列位置就是段落錨點 #s-N
  summaryLines: string[];
  sections: SectionSegment[];
}

function getEpisodeFileNames() {
  if (!fs.existsSync(episodesDirectory)) return [];
  return fs.readdirSync(episodesDirectory).filter((fileName) => fileName.endsWith('.md'));
}

export function getAllEpisodeIds() {
  return getEpisodeFileNames().map((fileName) => {
    return {
      params: {
        id: fileName.replace(/\.md$/, ''),
      },
    };
  });
}

export function getEpisodeData(id: string): EpisodeData | null {
  const fullPath = path.join(episodesDirectory, `${id}.md`);
  if (!fs.existsSync(fullPath)) return null;
  const fileContents = fs.readFileSync(fullPath, 'utf8');

  // Use gray-matter to parse the post metadata section
  const matterResult = matter(fileContents);
  
  // Parse Content
  const content = matterResult.content;
  
  // Extract Summary
  const summaryMatch = content.match(/##\s*【精簡總結】([\s\S]*?)(?=\n##\s*【|$)/);
  if (!summaryMatch) {
    console.warn(`[markdown] Episode "${id}": Could not find 【精簡總結】 section. Check Markdown formatting.`);
  }
  const summaryText = summaryMatch ? summaryMatch[1] : '';
  const summary = summaryText
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => line.replace(/^[\*\-]\s*/, '').trim());

  // Extract Cards (無損還原 or 段落紀錄)
  const cardsMatch = content.match(/##\s*【(?:無損還原|段落紀錄)】([\s\S]*?)(?=\n##\s*【|$)/);
  if (!cardsMatch) {
    console.warn(`[markdown] Episode "${id}": Could not find 【無損還原 / 段落紀錄】 section. Check Markdown formatting.`);
  }
  const cardsText = cardsMatch ? cardsMatch[1] : '';
  
  const cardSections = cardsText.split('### ').map(s => s.trim()).filter(Boolean);
  const cards: EpisodeCard[] = cardSections.map(section => {
    const lines = section.split('\n');
    // 開頭的 [mm:ss] 是這一段在逐字稿裡開始的位置，卡片上的「▶ 時間」鈕從這裡跳去逐字稿
    const timeMatch = lines[0].trim().match(/^\[(\d{2}:\d{2}(?::\d{2})?)\]\s*/);
    const headerLine = lines[0].trim().slice(timeMatch?.[0].length ?? 0);
    // Parse tag and title from "一般話題 1人的廣播，不一樣的節奏"
    // Assuming format is "[Tag] Title" separated by space
    const firstSpaceIndex = headerLine.indexOf(' ');
    let tag = '';
    let title = headerLine;
    
    if (headerLine.startsWith('[')) {
      const closingBracketIndex = headerLine.indexOf(']');
      if (closingBracketIndex !== -1) {
        tag = headerLine.substring(1, closingBracketIndex).trim();
        title = headerLine.substring(closingBracketIndex + 1).trim();
      }
    } else if (firstSpaceIndex !== -1) {
      tag = headerLine.substring(0, firstSpaceIndex).trim();
      title = headerLine.substring(firstSpaceIndex + 1).trim();
    }

    const bodyContent = lines.slice(1).map(line => line.trim()).filter(Boolean);

    return { tag, title, time: timeMatch?.[1], content: bodyContent };
  });

  // 精華片段：### [mm:ss–mm:ss] 標題，下一行 > 精華句，再下面 - 起 [mm:ss] …、- 鋪 …、- 收 …
  const clipsText = content.match(/##\s*【精華片段】([\s\S]*?)(?=\n##\s*【|$)/)?.[1] ?? '';
  const clips: EpisodeClip[] = clipsText.split(/^(?=###)/m).flatMap(block => {
    const head = block.match(/^###\s*\[(\d{2}:\d{2})–(\d{2}:\d{2})\]\s*(.+?)\s*\n\s*>\s*(.+?)\s*$/m);
    if (!head) return [];
    const [, start, end, title, quote] = head;
    const beats = [...block.matchAll(/^-\s*(起|鋪|收)\s*\[(\d{2}:\d{2})\]\s*(.+?)\s*$/gm)]
      .map(([, kind, time, text]) => ({ kind, time, text }));
    return [{ start, end, title, quote, beats }];
  });

  // Extract Transcript
  const transcriptMatch = content.match(/##\s*【完整逐字稿】([\s\S]*)$/);
  const transcript: TranscriptLine[] = [];
    if (transcriptMatch) {
      const transcriptText = transcriptMatch[1];
      const lines = transcriptText.split('\n');
      // [mm:ss.d]：小數可有可無，time 只取整秒那段
      const lineRegex = /^\[((\d{2}:\d{2}(?::\d{2})?)(?:\.\d)?)\]\s*\[(.*?)\]\s*(.*)$/;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const match = trimmed.match(lineRegex);
        if (match) {
          transcript.push({
            time: match[2],
            seconds: toSeconds(match[1]),
            speaker: match[3],
            text: match[4]
          });
        }
      }
    }

  const durationSec = computeEpisodeDurationSec(cards, transcript);

  return {
    id,
    title: matterResult.data.title || '',
    date: typeof matterResult.data.date === 'string' 
      ? matterResult.data.date 
      : matterResult.data.date instanceof Date 
        ? matterResult.data.date.toISOString().split('T')[0]
        : '',
    episodeNumber: matterResult.data.episode || parseInt(id.replace('ep', '')),
    durationSec,
    summary,
    cards,
    clips,
    transcript,
    youtubeUrl: matterResult.data.youtube || undefined,
    guest: matterResult.data.guest || undefined
  };
}

export function getAllEpisodes(): EpisodeData[] {
  const allEpisodes = getEpisodeFileNames().map((fileName) => {
    const id = fileName.replace(/\.md$/, '');
    return getEpisodeData(id);
  }).filter(Boolean) as EpisodeData[];

  // Sort by episode number descending
  return allEpisodes.sort((a, b) => {
    return b.episodeNumber - a.episodeNumber;
  });
}

export function getAllEpisodeListItems(): EpisodeListItem[] {
  return getAllEpisodes().map((episode) => ({
    id: episode.id,
    title: episode.title,
    date: episode.date,
    episodeNumber: episode.episodeNumber,
    durationSec: episode.durationSec,
    summary: episode.summary[0] || '',
    guest: episode.guest,
    youtubeUrl: episode.youtubeUrl,
    summaryLines: episode.summary.map((line) => line.replaceAll('**', '')),
    sections: buildSectionSegments(episode.cards, episode.durationSec),
  }));
}
