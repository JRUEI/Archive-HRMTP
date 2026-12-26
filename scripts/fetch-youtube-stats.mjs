import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const PLAYLIST_ID = "PLR2DEPLZ9lvFrj9JFZJtRgCSS1gJb3Dvd";
const PLAYLIST_URL = `https://www.youtube.com/playlist?list=${PLAYLIST_ID}`;
const CONCURRENCY = 6;

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const episodesDir = path.join(projectRoot, "content", "episodes");
const outputPath = path.join(projectRoot, "content", "stats.json");

function resolveYtDlp() {
  if (process.env.YTDLP_BIN) return process.env.YTDLP_BIN;
  const homebrewPath = "/opt/homebrew/bin/yt-dlp";
  if (fs.existsSync(homebrewPath)) return homebrewPath;
  return "yt-dlp";
}

function getTaipeiTimeParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const iso = `${date}T${hour}:${parts.minute}:${parts.second}+08:00`;
  return { date, iso };
}

function extractVideoId(url) {
  if (typeof url !== "string" || !url) return null;
  const vMatch = url.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if (vMatch) return vMatch[1];
  const shortMatch = url.match(/youtu\.be\/([A-Za-z0-9_-]{11})/);
  return shortMatch ? shortMatch[1] : null;
}

function parseFrontMatterFields(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const block = match[1];
  const epMatch = block.match(/^episode:\s*(\d+)\s*$/m);
  const ytMatch = block.match(/^youtube:\s*["']?([^"'\r\n]+)["']?\s*$/m);
  return {
    episode: epMatch ? Number(epMatch[1]) : undefined,
    youtube: ytMatch ? ytMatch[1].trim() : undefined,
  };
}

function loadEpisodeVideoMap() {
  const map = new Map();
  if (!fs.existsSync(episodesDir)) return map;
  for (const fileName of fs.readdirSync(episodesDir)) {
    if (!fileName.endsWith(".md")) continue;
    const raw = fs.readFileSync(path.join(episodesDir, fileName), "utf8");
    const parsed = parseFrontMatterFields(raw);
    const id = fileName.replace(/\.md$/, "");
    const episodeNumber = Number(parsed.episode || id.replace(/^ep/, ""));
    const videoId = extractVideoId(parsed.youtube);
    if (videoId && Number.isInteger(episodeNumber)) {
      map.set(videoId, { id, episode: episodeNumber });
    }
  }
  return map;
}

async function runYtDlp(bin, args) {
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 32 * 1024 * 1024,
    timeout: 60_000,
  });
  return JSON.parse(stdout);
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

function parseEpisodeNumberFromTitle(title) {
  if (typeof title !== "string") return null;
  const m = title.match(/第\s*(\d+)\s*回/);
  return m ? Number(m[1]) : null;
}

function loadExistingSnapshots() {
  if (!fs.existsSync(outputPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(outputPath, "utf8"));
    if (!Array.isArray(raw.snapshots)) return [];
    return raw.snapshots.filter(
      (s) =>
        s &&
        typeof s.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(s.date) &&
        typeof s.totalViews === "number" &&
        s.byEpisode &&
        typeof s.byEpisode === "object",
    );
  } catch (err) {
    console.warn(`[stats] 無法讀取既有 snapshots，將重新建立：${err.message}`);
    return [];
  }
}

async function main() {
  const ytDlp = resolveYtDlp();
  const epByVideoId = loadEpisodeVideoMap();

  console.log(`[stats] 透過 ${ytDlp} 讀取公開播放清單 ${PLAYLIST_ID}...`);
  const playlist = await runYtDlp(ytDlp, [
    "--no-cookies",
    "--flat-playlist",
    "--dump-single-json",
    "--no-warnings",
    PLAYLIST_URL,
  ]);

  const entries = Array.isArray(playlist.entries) ? playlist.entries : [];
  if (!entries.length) {
    throw new Error("播放清單未回傳任何影片項目");
  }

  const detailed = await mapWithConcurrency(entries, CONCURRENCY, async (entry) => {
    const videoId = entry.id;
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const info = await runYtDlp(ytDlp, [
      "--no-cookies",
      "--skip-download",
      "--dump-json",
      "--no-warnings",
      url,
    ]);

    const mapped = epByVideoId.get(videoId);
    const episodeNumber = mapped?.episode ?? parseEpisodeNumberFromTitle(info.title || entry.title);
    if (!Number.isInteger(episodeNumber)) {
      throw new Error(`無法辨識影片 ${videoId}（${info.title || entry.title}）的集數`);
    }

    const views = Number(info.view_count);
    const likes = typeof info.like_count === "number" ? info.like_count : 0;
    const comments = typeof info.comment_count === "number" ? info.comment_count : 0;
    const duration = typeof info.duration === "number" ? Math.round(info.duration) : 0;

    if (!Number.isFinite(views) || views < 0) {
      throw new Error(`第 ${episodeNumber} 回（${videoId}）缺少有效的公開觀看數`);
    }

    return {
      episode: episodeNumber,
      episodeId: mapped?.id ?? `ep${String(episodeNumber).padStart(2, "0")}`,
      videoId,
      views,
      likes,
      comments,
      duration,
    };
  });

  detailed.sort((a, b) => a.episode - b.episode);

  const { date: todayTaipei, iso: updatedAt } = getTaipeiTimeParts();
  const totalViews = detailed.reduce((sum, ep) => sum + ep.views, 0);
  const totalLikes = detailed.reduce((sum, ep) => sum + ep.likes, 0);

  const byEpisode = {};
  for (const ep of detailed) {
    byEpisode[String(ep.episode)] = ep.views;
  }

  const todaySnapshot = {
    date: todayTaipei,
    totalViews,
    totalLikes,
    episodeCount: detailed.length,
    byEpisode,
  };

  // 同日重跑覆寫當日快照，保留其他日期快照並按日期遞增排序
  const previousSnapshots = loadExistingSnapshots().filter((s) => s.date !== todayTaipei);
  const snapshots = [...previousSnapshots, todaySnapshot].sort((a, b) => a.date.localeCompare(b.date));

  const payload = {
    updatedAt,
    playlistId: PLAYLIST_ID,
    source: "youtube-public-metadata",
    episodes: detailed,
    snapshots,
  };

  fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(
    `[stats] 已更新 content/stats.json：共 ${detailed.length} 回、總觀看 ${totalViews.toLocaleString("en-US")}、總按讚 ${totalLikes.toLocaleString("en-US")}、快照數 ${snapshots.length}（最新日期 ${todayTaipei}）`,
  );
}

main().catch((err) => {
  console.error(`[stats] 抓取失敗：${err.message}`);
  process.exit(1);
});
