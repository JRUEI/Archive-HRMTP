import type { Metadata } from 'next';
import { getStatsPageData } from '@/lib/stats';
import StatsDashboard from '@/components/StatsDashboard';

export const metadata: Metadata = {
  title: '節目數據 — はるまとぺーじ 非官方紀錄站',
  description: '「はるまとぺーじ」各回 YouTube 公開觀看數、按讚數、來賓回與個人回熱度對比與走勢紀錄。',
};

export default function StatsPage() {
  const data = getStatsPageData();

  return (
    <div className="nb-wrap">
      <StatsDashboard data={data} />
    </div>
  );
}
