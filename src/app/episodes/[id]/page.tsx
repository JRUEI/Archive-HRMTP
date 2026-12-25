import { getEpisodeData, getAllEpisodeIds, getAllEpisodeListItems, type EpisodeListItem } from '@/lib/markdown';
import EpisodeViewer from '@/components/EpisodeViewer';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export const dynamicParams = false;

// Pre-render every episode from the committed Markdown content at build time.
export async function generateStaticParams() {
  const ids = getAllEpisodeIds();
  return ids.map((id) => ({
    id: id.params.id,
  }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const resolvedParams = await params;
  const episode = getEpisodeData(resolvedParams.id);
  if (!episode) return { title: 'はるまとぺーじ 非官方紀錄站' };
  return {
    title: `第 ${episode.episodeNumber} 回 ${episode.title} — はるまとぺーじ`,
    description: episode.summary[0] || `「はるまとぺーじ」第 ${episode.episodeNumber} 回`,
  };
}

export default async function EpisodePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const episode = getEpisodeData(resolvedParams.id);

  if (!episode) {
    notFound();
  }

  // 列表由新到舊排：前一個是下一回（較新），後一個是上一回（較舊）。只傳 id 與標題，不多送逐字稿
  const list = getAllEpisodeListItems();
  const i = list.findIndex((ep) => ep.id === episode.id);
  const nav = (ep?: EpisodeListItem) => ep && { id: ep.id, episodeNumber: ep.episodeNumber, title: ep.title };

  return (
    <EpisodeViewer episode={episode} prev={nav(list[i + 1])} next={nav(list[i - 1])} />
  );
}
