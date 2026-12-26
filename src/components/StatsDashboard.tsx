'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { EnrichedEpisodeStat, StatsPageData } from '@/lib/stats';
import { formatTimeMMSS } from '@/lib/notebook';

type FilterKind = 'all' | 'guest' | 'solo';
type SortKind = 'views-desc' | 'ep-desc' | 'ep-asc' | 'likes-desc';
type ChartTab = 'timeline' | 'growth';

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function epLabel(ep: number): string {
  return `EP.${String(ep).padStart(2, '0')}`;
}

function formatTotalDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatUpdatedAt(iso: string): string {
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return iso || '尚未更新';
  return `${m[1]} ${m[2]}`;
}

function isEpisodeFresh(ep: EnrichedEpisodeStat | undefined, updatedAt: string): boolean {
  if (!ep?.date || !updatedAt) return false;
  const epDateMs = Date.parse(`${ep.date}T00:00:00+08:00`);
  const updatedMs = Date.parse(updatedAt);
  if (!Number.isFinite(epDateMs) || !Number.isFinite(updatedMs)) return false;
  const diffHours = (updatedMs - epDateMs) / (1000 * 60 * 60);
  return diffHours >= 0 && diffHours <= 72;
}

function computeMedian(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export default function StatsDashboard({ data }: { data: StatsPageData }) {
  const episodes = data.episodes;
  const snapshots = data.snapshots;

  const latestEp = episodes[episodes.length - 1];
  const latestIsFresh = isEpisodeFresh(latestEp, data.updatedAt);

  const [excludeLatest, setExcludeLatest] = useState<boolean>(latestIsFresh);
  const [chartTab, setChartTab] = useState<ChartTab>('timeline');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [sortBy, setSortBy] = useState<SortKind>('views-desc');
  const [activeRail, setActiveRail] = useState<string>('sec-kpi');

  const topGuestEp = useMemo(() => {
    const guests = episodes.filter((e) => Boolean(e.guest));
    return guests.reduce<EnrichedEpisodeStat | undefined>(
      (best, cur) => (!best || cur.views > best.views ? cur : best),
      undefined,
    );
  }, [episodes]);

  const [selectedEpNum, setSelectedEpNum] = useState<number>(
    () => topGuestEp?.episode ?? episodes[0]?.episode ?? 1,
  );

  const summary = useMemo(() => {
    const count = episodes.length;
    const totalViews = episodes.reduce((s, e) => s + e.views, 0);
    const totalLikes = episodes.reduce((s, e) => s + e.likes, 0);
    const totalDuration = episodes.reduce((s, e) => s + e.duration, 0);
    const avgViews = count ? totalViews / count : 0;
    const medianViews = computeMedian(episodes.map((e) => e.views));
    const avgLikes = count ? totalLikes / count : 0;
    const likeRate = totalViews ? (totalLikes / totalViews) * 100 : 0;

    const exLatest = latestEp && count > 1 ? episodes.filter((e) => e.episode !== latestEp.episode) : episodes;
    const avgExLatest = exLatest.length
      ? exLatest.reduce((s, e) => s + e.views, 0) / exLatest.length
      : avgViews;

    const topEp = episodes.reduce<EnrichedEpisodeStat | undefined>(
      (best, cur) => (!best || cur.views > best.views ? cur : best),
      undefined,
    );

    const maxViews = topEp?.views ?? 1;

    const topSolo = episodes
      .filter((e) => !e.guest)
      .reduce<EnrichedEpisodeStat | undefined>(
        (best, cur) => (!best || cur.views > best.views ? cur : best),
        undefined,
      );

    const secondSolo = episodes
      .filter((e) => !e.guest && e.episode !== topSolo?.episode)
      .reduce<EnrichedEpisodeStat | undefined>(
        (best, cur) => (!best || cur.views > best.views ? cur : best),
        undefined,
      );

    const highestLikeRateEp = episodes.reduce<EnrichedEpisodeStat | undefined>(
      (best, cur) => {
        if (!cur.views) return best;
        if (!best || cur.likes / cur.views > best.likes / best.views) return cur;
        return best;
      },
      undefined,
    );

    return {
      count,
      totalViews,
      totalLikes,
      totalDuration,
      avgViews,
      medianViews,
      avgLikes,
      likeRate,
      avgExLatest,
      topEp,
      maxViews,
      topSolo,
      secondSolo,
      highestLikeRateEp,
      guestCountAll: episodes.filter((e) => Boolean(e.guest)).length,
      soloCountAll: episodes.filter((e) => !e.guest).length,
    };
  }, [episodes, latestEp]);

  const compare = useMemo(() => {
    const base = excludeLatest && latestEp
      ? episodes.filter((e) => e.episode !== latestEp.episode)
      : episodes;
    const guests = base.filter((e) => Boolean(e.guest));
    const solos = base.filter((e) => !e.guest);

    const gSum = guests.reduce((s, e) => s + e.views, 0);
    const sSum = solos.reduce((s, e) => s + e.views, 0);
    const gAvg = guests.length ? gSum / guests.length : 0;
    const sAvg = solos.length ? sSum / solos.length : 0;
    const gLikesAvg = guests.length ? guests.reduce((s, e) => s + e.likes, 0) / guests.length : 0;
    const sLikesAvg = solos.length ? solos.reduce((s, e) => s + e.likes, 0) / solos.length : 0;
    const gTop = guests.reduce<EnrichedEpisodeStat | undefined>(
      (best, cur) => (!best || cur.views > best.views ? cur : best),
      undefined,
    );
    const sTop = solos.reduce<EnrichedEpisodeStat | undefined>(
      (best, cur) => (!best || cur.views > best.views ? cur : best),
      undefined,
    );
    const ratio = sAvg > 0 ? gAvg / sAvg : 1;
    const pctDiff = (ratio - 1) * 100;
    const maxAvg = Math.max(gAvg, sAvg, 1);

    const guestsOver4k = guests.filter((e) => e.views >= 4000).length;

    return {
      guestsCount: guests.length,
      solosCount: solos.length,
      gSum,
      sSum,
      gAvg,
      sAvg,
      gLikesAvg,
      sLikesAvg,
      gTop,
      sTop,
      ratio,
      pctDiff,
      gBarPct: (gAvg / maxAvg) * 100,
      sBarPct: (sAvg / maxAvg) * 100,
      guestsOver4k,
    };
  }, [episodes, excludeLatest, latestEp]);

  const selectedEp = useMemo(
    () => episodes.find((e) => e.episode === selectedEpNum) ?? episodes[0],
    [episodes, selectedEpNum],
  );

  const rankedEpisodes = useMemo(() => {
    let list = [...episodes];
    if (filter === 'guest') list = list.filter((e) => Boolean(e.guest));
    if (filter === 'solo') list = list.filter((e) => !e.guest);

    if (sortBy === 'views-desc') list.sort((a, b) => b.views - a.views);
    else if (sortBy === 'ep-desc') list.sort((a, b) => b.episode - a.episode);
    else if (sortBy === 'ep-asc') list.sort((a, b) => a.episode - b.episode);
    else if (sortBy === 'likes-desc') list.sort((a, b) => b.likes - a.likes);

    return list;
  }, [episodes, filter, sortBy]);

  if (!episodes.length) {
    return (
      <section className="nb-sheet nb-sheet-first nb-sheet-full">
        <h1 className="nb-hero-title">節目數據尚未建立</h1>
        <p className="text-[length:var(--fs-body)]">
          請先執行 <code>npm run stats:fetch</code> 讀取官方公開播放清單資料。
        </p>
      </section>
    );
  }

  // SVG 視圖 A：按播出順序（EP.01 -> 最新回）
  const chartW = 820;
  const chartH = 304;
  const padL = 56;
  const padR = 26;
  const padT = 32;
  const padB = 42;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const yMax = Math.max(9000, Math.ceil((summary.maxViews * 1.15) / 1000) * 1000);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round((yMax * r) / 500) * 500);

  const xOf = (idx: number) =>
    episodes.length <= 1 ? padL + plotW / 2 : padL + (idx / (episodes.length - 1)) * plotW;
  const yOf = (val: number) => padT + plotH - (val / yMax) * plotH;

  const topCallouts = new Set<number>([
    ...([...episodes].sort((a, b) => b.views - a.views).slice(0, 4).map((e) => e.episode)),
    latestEp.episode,
  ]);

  const timelinePoints = episodes
    .map((e, i) => `${xOf(i).toFixed(1)},${yOf(e.views).toFixed(1)}`)
    .join(' ');

  // SVG 視圖 B：多期快照真實成長折線（snapshots.length >= 2 時啟用）
  const hasGrowthHistory = snapshots.length >= 2;
  const growthChart = (() => {
    if (!hasGrowthHistory) return null;
    const gW = 820;
    const gH = 268;
    const gPadL = 66;
    const gPadR = 32;
    const gPadT = 30;
    const gPadB = 42;
    const gPlotW = gW - gPadL - gPadR;
    const gPlotH = gH - gPadT - gPadB;
    const totals = snapshots.map((s) => s.totalViews);
    const minV = Math.min(...totals);
    const maxV = Math.max(...totals);
    const span = Math.max(maxV - minV, Math.round(maxV * 0.1), 1000);
    const lo = Math.max(0, Math.floor((minV - span * 0.2) / 500) * 500);
    const hi = Math.ceil((maxV + span * 0.2) / 500) * 500;
    const gx = (i: number) => gPadL + (i / (snapshots.length - 1)) * gPlotW;
    const gy = (v: number) => gPadT + gPlotH - ((v - lo) / Math.max(hi - lo, 1)) * gPlotH;
    const pts = snapshots.map((s, i) => `${gx(i).toFixed(1)},${gy(s.totalViews).toFixed(1)}`).join(' ');
    const ticks = [0, 0.5, 1].map((r) => Math.round(lo + (hi - lo) * r));
    return { gW, gH, gPadL, gPadR, gPadT, gPlotH, gx, gy, pts, ticks };
  })();

  const sortLabels: Record<SortKind, string> = {
    'views-desc': '觀看數高到低',
    'ep-desc': '最新回優先',
    'ep-asc': '從第 1 回正序',
    'likes-desc': '按讚數高到低',
  };

  const filterText =
    filter === 'all'
      ? `全部 ${summary.count} 回`
      : filter === 'guest'
        ? `僅來賓回（${summary.guestCountAll} 回）`
        : `僅個人回（${summary.soloCountAll} 回）`;

  const deltaLabel =
    compare.pctDiff >= 0
      ? `來賓回均看高出 +${compare.pctDiff.toFixed(1)}%（${compare.ratio.toFixed(2)} 倍）`
      : `個人回均看高出 +${Math.abs(compare.pctDiff).toFixed(1)}%`;

  const railItems = [
    { id: 'sec-kpi', kicker: '01 · KPI', label: '數據總覽', kind: 'edge' as const },
    { id: 'sec-compare', kicker: '02 · 對比', label: '來賓 vs 個人', kind: 'unit' as const },
    { id: 'sec-trend', kicker: '03 · 走勢', label: '播出與成長', kind: 'talk' as const },
    { id: 'sec-ranking', kicker: '04 · 排行', label: `1–${summary.count} 回清單`, kind: 'unit' as const },
  ];

  const firstDate = episodes[0]?.date ?? '';
  const lastDate = latestEp?.date ?? '';

  return (
    <div className="nb-stats-shell">
      {/* 手機與平板快速索引條 */}
      <nav className="nb-stats-mobile-jump" aria-label="節目數據區塊跳轉">
        {railItems.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={`nb-stats-jump-link${item.kind === 'unit' ? ' is-lime' : ''}`}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <div className="nb-sheet nb-stats-sheet">
        {/* 右緣筆記本索引軌（桌機：互動書籤；手機：26px 比例色條） */}
        <div className="nb-rail nb-rail-sticky nb-stats-rail">
          <nav className="nb-idx nb-idx-desktop" aria-label="本頁書籤索引">
            {railItems.map((item) => {
              const kindClass =
                item.kind === 'edge'
                  ? 'nb-idx-edge'
                  : item.kind === 'unit'
                    ? 'nb-idx-unit'
                    : 'nb-idx-talk';
              const isActive = activeRail === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={() => setActiveRail(item.id)}
                  className={`nb-idx-item nb-stats-rail-item ${kindClass}${isActive ? ' nb-idx-current' : ''}`}
                >
                  <span className="nb-stats-rail-kicker">{item.kicker}</span>
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
          <div className="nb-idx nb-idx-edge-strip" aria-hidden="true">
            {railItems.map((item) => {
              const kindClass =
                item.kind === 'edge'
                  ? 'nb-idx-edge'
                  : item.kind === 'unit'
                    ? 'nb-idx-unit'
                    : 'nb-idx-talk';
              return <span key={item.id} className={`nb-idx-strip-slice ${kindClass}`} />;
            })}
          </div>
        </div>

        {/* 紙頁頁首 */}
        <header id="sec-kpi" className="nb-stats-head">
          <div className="nb-meta-line">
            <span className="nb-ep-badge">節目數據</span>
            <span className="nb-stats-meta-sub">
              涵蓋第 1～{summary.count} 回（{firstDate} ～ {lastDate}）
            </span>
            <span className="nb-stats-meta-sub">
              快照：{formatUpdatedAt(data.updatedAt)}
            </span>
          </div>
          <h1 className="nb-stats-title">はるまとぺーじ 觀看數筆記</h1>
          <p className="nb-stats-desc">
            收錄 YouTube 官方播放清單公開觀看數、按讚與片長，對照來賓回與個人回的收聽熱度分布。資料由排程定期寫入靜態紀錄，不含任何外部追蹤碼。
          </p>
        </header>

        {/* 1. KPI 四格總覽 */}
        <section className="nb-stats-kpi-grid" aria-label="關鍵數據總覽">
          <div className="nb-stats-kpi-card is-lime">
            <span className="nb-stats-kpi-label">全節目累計觀看</span>
            <div className="nb-stats-kpi-val">
              {fmtNum(summary.totalViews)}
              <span className="nb-stats-kpi-unit">次</span>
            </div>
            <div className="nb-stats-kpi-sub">
              {summary.count} 回合計・總片長 {formatTotalDuration(summary.totalDuration)}
            </div>
          </div>

          <div className="nb-stats-kpi-card">
            <span className="nb-stats-kpi-label">回均觀看（中位數）</span>
            <div className="nb-stats-kpi-val">
              {fmtNum(summary.avgViews)}
              <span className="nb-stats-kpi-unit">次</span>
            </div>
            <div className="nb-stats-kpi-sub">
              中位數 {fmtNum(summary.medianViews)}
              {latestIsFresh && latestEp
                ? `・不含剛播 ${epLabel(latestEp.episode)} 均看 ${fmtNum(summary.avgExLatest)}`
                : ''}
            </div>
          </div>

          <div className="nb-stats-kpi-card is-lime">
            <span className="nb-stats-kpi-label">最高觀看回</span>
            <div className="nb-stats-kpi-val">
              {fmtNum(summary.topEp?.views ?? 0)}
              <span className="nb-stats-kpi-unit">次</span>
            </div>
            <div className="nb-stats-kpi-sub">
              {summary.topEp
                ? `${epLabel(summary.topEp.episode)} ${summary.topEp.guest || '個人回'}`
                : ''}
              {topGuestEp && topGuestEp.episode !== summary.topEp?.episode
                ? `｜來賓最高 ${epLabel(topGuestEp.episode)} ${topGuestEp.guest} ${fmtNum(topGuestEp.views)}`
                : ''}
            </div>
          </div>

          <div className="nb-stats-kpi-card">
            <span className="nb-stats-kpi-label">累計公開按讚</span>
            <div className="nb-stats-kpi-val">
              {fmtNum(summary.totalLikes)}
              <span className="nb-stats-kpi-unit">讚</span>
            </div>
            <div className="nb-stats-kpi-sub">
              回均 {fmtNum(summary.avgLikes)} 讚・整體按讚率 {summary.likeRate.toFixed(2)}%
            </div>
          </div>
        </section>

        {/* 2. 來賓回 vs 個人回真實對比 */}
        <section id="sec-compare" className="nb-stats-sec" aria-labelledby="heading-compare">
          <h2 id="heading-compare" className="nb-stats-sec-h">
            <span>來賓回 vs 個人回真實對比</span>
            <span className="nb-stats-sec-sub">
              來賓回 {summary.guestCountAll} 回・個人回 {summary.soloCountAll} 回
            </span>
          </h2>

          {latestEp && (
            <div className="nb-stats-compare-toolbar">
              <label className="nb-stats-toggle-label">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={excludeLatest}
                  onChange={() => setExcludeLatest((v) => !v)}
                />
                <span
                  aria-hidden="true"
                  className="nb-switch"
                  data-on={excludeLatest ? 'true' : 'false'}
                >
                  <span className="nb-switch-thumb" />
                </span>
                <span>
                  排除最新一回 {epLabel(latestEp.episode)}（{latestEp.date}
                  {latestIsFresh ? ' 剛播出，避免拉低均值' : ' 播出'}）
                </span>
              </label>
              <span className="nb-stats-delta-badge">{deltaLabel}</span>
            </div>
          )}

          <div className="nb-stats-compare-grid">
            <div className="nb-stats-compare-side is-guest">
              <div className="nb-stats-compare-head">
                <span className="nb-stats-tag-guest">來賓回</span>
                <span className="nb-stats-compare-count">
                  {compare.guestsCount} 回
                  {excludeLatest && latestEp?.guest ? `（排除 ${epLabel(latestEp.episode)}）` : ''}
                </span>
              </div>
              <div className="nb-stats-compare-big">
                {fmtNum(compare.gAvg)}
                <span>次 / 回均觀看</span>
              </div>
              <div className="nb-stats-bar-track" aria-hidden="true">
                <div className="nb-stats-bar-guest" style={{ width: `${compare.gBarPct.toFixed(1)}%` }} />
              </div>
              <div className="nb-stats-mini-grid">
                <div>
                  <strong>{fmtNum(compare.gSum)}</strong>
                  <span>合計觀看</span>
                </div>
                <div>
                  <strong>{fmtNum(compare.gLikesAvg)}</strong>
                  <span>回均按讚</span>
                </div>
                <div>
                  <strong>
                    {compare.gTop ? `${epLabel(compare.gTop.episode)} (${fmtNum(compare.gTop.views)})` : '—'}
                  </strong>
                  <span>最高回</span>
                </div>
              </div>
            </div>

            <div className="nb-stats-compare-side">
              <div className="nb-stats-compare-head">
                <span className="nb-stats-tag-solo">個人回</span>
                <span className="nb-stats-compare-count">
                  {compare.solosCount} 回
                  {excludeLatest && latestEp && !latestEp.guest ? `（排除 ${epLabel(latestEp.episode)}）` : ''}
                </span>
              </div>
              <div className="nb-stats-compare-big">
                {fmtNum(compare.sAvg)}
                <span>次 / 回均觀看</span>
              </div>
              <div className="nb-stats-bar-track" aria-hidden="true">
                <div className="nb-stats-bar-solo" style={{ width: `${compare.sBarPct.toFixed(1)}%` }} />
              </div>
              <div className="nb-stats-mini-grid">
                <div>
                  <strong>{fmtNum(compare.sSum)}</strong>
                  <span>合計觀看</span>
                </div>
                <div>
                  <strong>{fmtNum(compare.sLikesAvg)}</strong>
                  <span>回均按讚</span>
                </div>
                <div>
                  <strong>
                    {compare.sTop ? `${epLabel(compare.sTop.episode)} (${fmtNum(compare.sTop.views)})` : '—'}
                  </strong>
                  <span>最高回</span>
                </div>
              </div>
            </div>
          </div>

          <div className="nb-stats-insights">
            <div className="nb-stats-insight-card">
              <h3>來賓效應穩定拉抬基本盤</h3>
              <p>
                目前比較範圍內來賓回均看 {fmtNum(compare.gAvg)} 次，共有 {compare.guestsOver4k}{' '}
                回來賓回突破 4,000 次觀看，跨粉絲群引流效果鮮明。
              </p>
            </div>
            <div className="nb-stats-insight-card">
              <h3>節目高峰與個人回亮點</h3>
              <p>
                {summary.topEp ? `${epLabel(summary.topEp.episode)}（${fmtNum(summary.topEp.views)}）` : ''}
                {topGuestEp && topGuestEp.episode !== summary.topEp?.episode
                  ? `與 ${epLabel(topGuestEp.episode)} ${topGuestEp.guest}（${fmtNum(topGuestEp.views)}、${topGuestEp.likes} 讚）領先`
                  : ''}
                {summary.secondSolo
                  ? `；個人回除首回外以 ${epLabel(summary.secondSolo.episode)}（${fmtNum(summary.secondSolo.views)}）最突出。`
                  : '。'}
              </p>
            </div>
            <div className="nb-stats-insight-card">
              <h3>互動按讚率最高回</h3>
              <p>
                {summary.highestLikeRateEp
                  ? `${epLabel(summary.highestLikeRateEp.episode)} ${summary.highestLikeRateEp.guest || '個人回'}按讚率達 ${((summary.highestLikeRateEp.likes / summary.highestLikeRateEp.views) * 100).toFixed(1)}%（${summary.highestLikeRateEp.likes} 讚 / ${fmtNum(summary.highestLikeRateEp.views)} 次），${summary.highestLikeRateEp.episode === latestEp?.episode && latestIsFresh ? '屬最新回剛上線核心聽眾搶先收聽階段。' : '核心聽眾互動度高。'}`
                  : '尚無足夠資料。'}
              </p>
            </div>
          </div>
        </section>

        {/* 3. 播出走勢與多期快照成長趨勢 */}
        <section id="sec-trend" className="nb-stats-sec" aria-labelledby="heading-trend">
          <h2 id="heading-trend" className="nb-stats-sec-h">
            <span>播出走勢與成長趨勢</span>
            <span className="nb-stats-sec-sub">
              已記錄 {snapshots.length} 期快照
            </span>
          </h2>

          <div className="nb-stats-chart-tabs" role="tablist" aria-label="趨勢圖切換">
            <button
              type="button"
              className="nb-stats-tab-btn"
              aria-pressed={chartTab === 'timeline'}
              onClick={() => setChartTab('timeline')}
            >
              按播出順序（EP.01→{String(latestEp.episode).padStart(2, '0')}）
            </button>
            <button
              type="button"
              className="nb-stats-tab-btn"
              aria-pressed={chartTab === 'growth'}
              onClick={() => setChartTab('growth')}
            >
              多期快照成長曲線（{snapshots.length} 期）
            </button>
          </div>

          {chartTab === 'timeline' ? (
            <div className="nb-stats-chart-frame">
              <div className="nb-stats-chart-legend">
                <div className="nb-stats-legend-items">
                  <span className="nb-stats-legend-item">
                    <span className="nb-stats-swatch is-guest" />
                    來賓回
                  </span>
                  <span className="nb-stats-legend-item">
                    <span className="nb-stats-swatch is-solo" />
                    個人回
                  </span>
                  <span className="nb-stats-legend-item">
                    <span className="nb-stats-swatch-dash" />
                    全節目平均（{fmtNum(summary.avgViews)}）
                  </span>
                </div>
                <span className="nb-stats-legend-hint">點擊圓點切換下方詳情</span>
              </div>

              <div className="nb-stats-svg-wrap">
                <svg
                  className="nb-stats-svg"
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  role="img"
                  aria-label={`第 1 至 ${summary.count} 回 YouTube 觀看數走勢折線圖`}
                >
                  {yTicks.map((v) => {
                    const y = yOf(v);
                    return (
                      <g key={v}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="var(--nb-rule)"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 10}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="12"
                          fontWeight="700"
                          fill="var(--nb-sub)"
                        >
                          {v === 0 ? '0' : `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`}
                        </text>
                      </g>
                    );
                  })}

                  {/* 平均線 */}
                  <line
                    x1={padL}
                    y1={yOf(summary.avgViews)}
                    x2={chartW - padR}
                    y2={yOf(summary.avgViews)}
                    stroke="var(--nb-sub)"
                    strokeWidth="1.5"
                    strokeDasharray="6 5"
                  />
                  <text
                    x={chartW - padR - 2}
                    y={yOf(summary.avgViews) - 6}
                    textAnchor="end"
                    fontSize="12"
                    fontWeight="800"
                    fill="var(--nb-sub)"
                  >
                    平均 {fmtNum(summary.avgViews)}
                  </text>

                  {/* 背景淡柱 */}
                  {episodes.map((e, i) => {
                    const cx = xOf(i);
                    const y = yOf(e.views);
                    const bh = padT + plotH - y;
                    return (
                      <rect
                        key={`bar-${e.episode}`}
                        x={cx - 10}
                        y={y}
                        width="20"
                        height={Math.max(0, bh)}
                        fill={e.guest ? 'var(--nb-stats-guest)' : 'var(--nb-stats-solo)'}
                        opacity="0.22"
                      />
                    );
                  })}

                  {/* 折線 */}
                  <polyline
                    fill="none"
                    stroke="var(--nb-ink)"
                    strokeWidth="2.5"
                    points={timelinePoints}
                    opacity="0.72"
                  />

                  {/* 節點與標籤 */}
                  {episodes.map((e, i) => {
                    const cx = xOf(i);
                    const cy = yOf(e.views);
                    const isSel = selectedEp?.episode === e.episode;
                    const fill = e.guest ? 'var(--nb-stats-guest)' : 'var(--nb-stats-solo)';
                    const prevEp = episodes[i - 1];
                    const nextEp = episodes[i + 1];
                    const dx =
                      prevEp && topCallouts.has(prevEp.episode) && Math.abs(prevEp.views - e.views) < 1200
                        ? 10
                        : nextEp && topCallouts.has(nextEp.episode) && Math.abs(nextEp.views - e.views) < 1200
                          ? -10
                          : 0;

                    return (
                      <g key={e.episode}>
                        {isSel && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r="11"
                            fill="none"
                            stroke="var(--nb-ink)"
                            strokeWidth="2.5"
                          />
                        )}
                        <g
                          className="cursor-pointer"
                          tabIndex={0}
                          role="button"
                          aria-label={`${epLabel(e.episode)} 觀看 ${fmtNum(e.views)} 次`}
                          onClick={() => setSelectedEpNum(e.episode)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter' || ev.key === ' ') {
                              ev.preventDefault();
                              setSelectedEpNum(e.episode);
                            }
                          }}
                        >
                          <circle cx={cx} cy={cy} r="14" fill="transparent" />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isSel ? 7 : 5.5}
                            fill={fill}
                            stroke="var(--nb-paper)"
                            strokeWidth="2"
                          />
                        </g>

                        {topCallouts.has(e.episode) && (
                          <text
                            x={cx + dx}
                            y={cy - 13}
                            textAnchor="middle"
                            fontSize="11.5"
                            fontWeight="900"
                            fill="var(--nb-ink)"
                          >
                            {fmtNum(e.views)}
                          </text>
                        )}

                        <text
                          x={cx}
                          y={chartH - 16}
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight={isSel ? '900' : '700'}
                          fill={isSel ? 'var(--nb-ink)' : 'var(--nb-sub)'}
                        >
                          {String(e.episode).padStart(2, '0')}
                        </text>
                      </g>
                    );
                  })}

                  <text x={padL} y={chartH - 2} fontSize="11" fontWeight="700" fill="var(--nb-sub)">
                    {firstDate}
                  </text>
                  <text
                    x={chartW - padR}
                    y={chartH - 2}
                    textAnchor="end"
                    fontSize="11"
                    fontWeight="700"
                    fill="var(--nb-sub)"
                  >
                    {lastDate}
                  </text>
                </svg>
              </div>

              {selectedEp && (
                <div className="nb-stats-detail-strip" aria-live="polite">
                  <div className="nb-stats-detail-main">
                    <span className="nb-stats-detail-title">
                      {epLabel(selectedEp.episode)}
                      {selectedEp.guest ? `【來賓：${selectedEp.guest}】` : '【個人回】'}
                      {selectedEp.title}
                    </span>
                    <div className="nb-stats-detail-nums">
                      <span>
                        觀看 <strong>{fmtNum(selectedEp.views)}</strong>
                      </span>
                      <span>
                        按讚 <strong>{selectedEp.likes}</strong>（
                        {selectedEp.views
                          ? `${((selectedEp.likes / selectedEp.views) * 100).toFixed(1)}%`
                          : '0%'}
                        ）
                      </span>
                      <span>
                        片長 <strong>{formatTimeMMSS(selectedEp.duration)}</strong>
                      </span>
                      <span>{selectedEp.date}</span>
                    </div>
                  </div>
                  <Link href={`/episodes/${selectedEp.episodeId}`} className="nb-btn nb-btn-sm">
                    讀這一回
                  </Link>
                </div>
              )}
            </div>
          ) : hasGrowthHistory && growthChart ? (
            <div className="nb-stats-chart-frame">
              <div className="nb-stats-chart-legend">
                <div className="nb-stats-legend-items">
                  <span className="nb-stats-legend-item">
                    <span className="nb-stats-swatch is-guest" />
                    全節目累計總觀看（真實多期快照）
                  </span>
                </div>
                <span className="nb-stats-legend-hint">
                  {snapshots[0].date} ～ {snapshots[snapshots.length - 1].date}
                </span>
              </div>

              <div className="nb-stats-svg-wrap">
                <svg
                  className="nb-stats-svg"
                  viewBox={`0 0 ${growthChart.gW} ${growthChart.gH}`}
                  role="img"
                  aria-label="多期快照累計觀看成長折線圖"
                >
                  {growthChart.ticks.map((v) => {
                    const y = growthChart.gy(v);
                    return (
                      <g key={v}>
                        <line
                          x1={growthChart.gPadL}
                          y1={y}
                          x2={growthChart.gW - growthChart.gPadR}
                          y2={y}
                          stroke="var(--nb-rule)"
                          strokeWidth="1"
                        />
                        <text
                          x={growthChart.gPadL - 10}
                          y={y + 4}
                          textAnchor="end"
                          fontSize="12"
                          fontWeight="700"
                          fill="var(--nb-sub)"
                        >
                          {fmtNum(v)}
                        </text>
                      </g>
                    );
                  })}

                  <polyline
                    fill="none"
                    stroke="var(--nb-stats-guest)"
                    strokeWidth="3"
                    points={growthChart.pts}
                  />

                  {snapshots.map((snap, i) => {
                    const cx = growthChart.gx(i);
                    const cy = growthChart.gy(snap.totalViews);
                    return (
                      <g key={snap.date}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r="6"
                          fill="var(--nb-stats-guest)"
                          stroke="var(--nb-paper)"
                          strokeWidth="2"
                        />
                        <text
                          x={cx}
                          y={cy - 12}
                          textAnchor="middle"
                          fontSize="11.5"
                          fontWeight="900"
                          fill="var(--nb-ink)"
                        >
                          {fmtNum(snap.totalViews)}
                        </text>
                        <text
                          x={cx}
                          y={growthChart.gH - 12}
                          textAnchor="middle"
                          fontSize="11.5"
                          fontWeight="700"
                          fill="var(--nb-sub)"
                        >
                          {snap.date.slice(5)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          ) : (
            <div className="nb-stats-chart-frame">
              <div className="nb-stats-snapshot-notice">
                <p className="nb-stats-snapshot-title">
                  目前已記錄 {snapshots.length} 期快照
                  {snapshots[0] ? `（${snapshots[0].date}）` : ''}，累積第 2 期起自動繪製成長曲線
                </p>
                <p className="nb-stats-snapshot-desc">
                  YouTube 公開欄位無法回溯歷史每日增量，本站不補畫任何推估點。後續排程每次更新資料時，會依日期自動寫入新快照至{' '}
                  <code>content/stats.json</code>，累積第 2 期後此區即自動切換為真實累計成長折線圖。
                </p>
                {snapshots[0] && (
                  <dl className="nb-stats-baseline-grid">
                    <div>
                      <dt>首期快照日</dt>
                      <dd>{snapshots[0].date}</dd>
                    </div>
                    <div>
                      <dt>基準總觀看</dt>
                      <dd>{fmtNum(snapshots[0].totalViews)} 次</dd>
                    </div>
                    <div>
                      <dt>基準總按讚</dt>
                      <dd>{fmtNum(snapshots[0].totalLikes)} 讚</dd>
                    </div>
                    <div>
                      <dt>收錄集數</dt>
                      <dd>第 1～{snapshots[0].episodeCount} 回</dd>
                    </div>
                  </dl>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 4. 第 1–N 回完整互動排行與篩選 */}
        <section id="sec-ranking" className="nb-stats-sec" aria-labelledby="heading-ranking">
          <h2 id="heading-ranking" className="nb-stats-sec-h">
            <span>第 1–{summary.count} 回完整排行與篩選</span>
            <span className="nb-stats-sec-sub">可直達各回筆記頁與原影片</span>
          </h2>

          <div className="nb-stats-rank-controls">
            <div className="nb-stats-control-group" role="group" aria-label="篩選集數類型">
              <span className="nb-stats-control-label">篩選</span>
              <button
                type="button"
                className="nb-stats-pill-btn"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                全部（{summary.count}）
              </button>
              <button
                type="button"
                className="nb-stats-pill-btn is-lime-active"
                aria-pressed={filter === 'guest'}
                onClick={() => setFilter('guest')}
              >
                僅來賓回（{summary.guestCountAll}）
              </button>
              <button
                type="button"
                className="nb-stats-pill-btn"
                aria-pressed={filter === 'solo'}
                onClick={() => setFilter('solo')}
              >
                僅個人回（{summary.soloCountAll}）
              </button>
            </div>

            <div className="nb-stats-control-group" role="group" aria-label="排序方式">
              <span className="nb-stats-control-label">排序</span>
              {(
                [
                  ['views-desc', '觀看高→低'],
                  ['ep-desc', '最新優先'],
                  ['ep-asc', '從第 1 回'],
                  ['likes-desc', '按讚高→低'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="nb-stats-pill-btn"
                  aria-pressed={sortBy === key}
                  onClick={() => setSortBy(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <p className="nb-stats-rank-status">
            顯示 {filterText}・依{sortLabels[sortBy]}排列・長條比例以最高回（{fmtNum(summary.maxViews)} 次）為基準
          </p>

          <ol className="nb-stats-rank-list" aria-live="polite">
            {rankedEpisodes.map((ep, idx) => {
              const isGuest = Boolean(ep.guest);
              const pct = Math.max(3, (ep.views / summary.maxViews) * 100).toFixed(1);
              const likeRate = ep.views ? ((ep.likes / ep.views) * 100).toFixed(1) : '0.0';
              const showRankPos = sortBy === 'views-desc' || sortBy === 'likes-desc';
              const isTop3 = showRankPos && idx < 3;
              const isFresh = ep.episode === latestEp?.episode && latestIsFresh;

              return (
                <li key={ep.episode} className="nb-stats-rank-row">
                  <div className="nb-stats-rank-num">
                    <span className={`nb-stats-rank-pos${isTop3 ? ' is-top' : ''}`}>
                      {showRankPos ? `#${idx + 1}` : '集數'}
                    </span>
                    <span className="nb-stats-rank-ep">{String(ep.episode).padStart(2, '0')}</span>
                  </div>

                  <div className="nb-stats-rank-main">
                    <div className="nb-stats-rank-meta">
                      {isGuest ? (
                        <span className="nb-stats-siori-guest">來賓：{ep.guest}</span>
                      ) : (
                        <span className="nb-stats-tag-solo-sm">個人回</span>
                      )}
                      {isFresh && <span className="nb-stats-tag-fresh">剛播出</span>}
                      <span className="nb-stats-rank-date">
                        {ep.date} ・ {formatTimeMMSS(ep.duration)}
                      </span>
                    </div>

                    <Link href={`/episodes/${ep.episodeId}`} className="nb-stats-rank-title">
                      {ep.title}
                    </Link>

                    <div className="nb-stats-rank-bar-track" aria-hidden="true">
                      <div
                        className={`nb-stats-rank-bar-fill ${isGuest ? 'is-guest' : 'is-solo'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="nb-stats-rank-metrics">
                    <div className="nb-stats-rank-views">
                      {fmtNum(ep.views)}
                      <span>次</span>
                    </div>
                    <div className="nb-stats-rank-sub">
                      {ep.likes} 讚 ({likeRate}%)・{ep.comments} 留言
                    </div>
                    <div className="nb-stats-rank-links">
                      <Link href={`/episodes/${ep.episodeId}`} className="nb-stats-inline-link">
                        讀這一回
                      </Link>
                      <a
                        href={ep.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nb-stats-inline-link is-yt"
                      >
                        YouTube ↗
                      </a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
