import { getAllEpisodeListItems } from '@/lib/markdown';
import HomeEpisodeList from '@/components/HomeEpisodeList';

export default function Home() {
  const episodes = getAllEpisodeListItems();

  return (
    <div className="nb-wrap">
      <HomeEpisodeList episodes={episodes} />
    </div>
  );
}
