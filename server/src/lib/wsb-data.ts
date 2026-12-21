import fs from "fs";
import path from "path";
import { parse } from "csv-parse/sync";
import { logger } from "./logger";

export interface WsbPost {
  post_id: string;
  title: string;
  body: string;
  flair: string;
  score: number;
  num_comments: number;
  upvote_ratio: number;
  date_utc: string;
  url: string;
  ticker: string;
  sentiment: string;
  classification_method: string;
}

let _posts: WsbPost[] | null = null;

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), process.cwd().endsWith("server") ? "../data" : "data");

export function loadWsbData(): WsbPost[] {
  if (_posts) return _posts;
  const csvPath = path.join(dataDir, "wsb_labeled.csv");
  if (!fs.existsSync(csvPath)) {
    logger.warn({ csvPath }, "wsb_labeled.csv not found");
    return [];
  }
  const raw = fs.readFileSync(csvPath, "utf-8");
  const records = parse(raw, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as Record<string, string>[];

  _posts = records.map((r) => ({
    post_id: r.post_id || "",
    title: r.title || "",
    body: r.body || "",
    flair: r.flair || "",
    score: parseFloat(r.score) || 0,
    num_comments: parseFloat(r.num_comments) || 0,
    upvote_ratio: parseFloat(r.upvote_ratio) || 0,
    date_utc: r.date_utc || "",
    url: r.url || "",
    ticker: r.ticker || "",
    sentiment: r.sentiment || "Neutral",
    classification_method: r.classification_method || "",
  }));

  logger.info({ count: _posts.length }, "WSB data loaded");
  return _posts;
}

export function loadTickerPrices(): Record<string, unknown>[] {
  const csvPath = path.join(dataDir, "ticker_prices.csv");
  if (!fs.existsSync(csvPath)) return [];
  const raw = fs.readFileSync(csvPath, "utf-8");
  return parse(raw, { columns: true, skip_empty_lines: true }) as Record<string, unknown>[];
}

function normalizeTickerMention(ticker: string, text: string): boolean {
  if (!ticker) return false;
  const t = ticker.toUpperCase();
  const upperText = text.toUpperCase();
  return (
    upperText.includes(`$${t}`) ||
    upperText.includes(` ${t} `) ||
    upperText.includes(` ${t},`) ||
    upperText.includes(` ${t}.`) ||
    upperText.startsWith(`${t} `) ||
    upperText.endsWith(` ${t}`)
  );
}

export function findPostsForTicker(ticker: string): WsbPost[] {
  const posts = loadWsbData();
  const t = ticker.toUpperCase();
  return posts.filter((p) => {
    if (p.ticker && p.ticker.toUpperCase() === t) return true;
    if (normalizeTickerMention(t, p.title)) return true;
    if (p.body && normalizeTickerMention(t, p.body)) return true;
    return false;
  });
}

export interface SentimentBreakdown {
  positive: number;
  negative: number;
  neutral: number;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
  total: number;
}

export function computeSentiment(posts: WsbPost[]): SentimentBreakdown {
  const total = posts.length;
  if (total === 0) {
    return { positive: 0, negative: 0, neutral: 0, positive_pct: 0, negative_pct: 0, neutral_pct: 0, total: 0 };
  }
  let positive = 0, negative = 0, neutral = 0;
  for (const p of posts) {
    const s = (p.sentiment || "").toLowerCase();
    if (s === "positive") positive++;
    else if (s === "negative" || s === "negitive") negative++;
    else neutral++;
  }
  return {
    positive,
    negative,
    neutral,
    positive_pct: Math.round((positive / total) * 100 * 10) / 10,
    negative_pct: Math.round((negative / total) * 100 * 10) / 10,
    neutral_pct: Math.round((neutral / total) * 100 * 10) / 10,
    total,
  };
}

export function computePrediction(sentiment: SentimentBreakdown, mentionsFound: number): {
  prediction: string;
  confidence_score: number;
  prediction_reason: string;
} {
  if (mentionsFound === 0) {
    return {
      prediction: "NEUTRAL",
      confidence_score: 0,
      prediction_reason: "No posts in the labeled WSB dataset mention this ticker, so there is no sentiment signal to base a prediction on.",
    };
  }

  const { positive_pct, negative_pct, neutral_pct, total } = sentiment;
  let prediction: string;
  let confidence_score: number;
  let prediction_reason: string;

  if (positive_pct >= 60) {
    prediction = "BULLISH";
    confidence_score = Math.min(95, Math.round(positive_pct + (total > 10 ? 10 : total)));
    prediction_reason = `${positive_pct}% of ${total} WSB posts mentioning this ticker are positive. Strong bullish signal from retail traders.`;
  } else if (negative_pct >= 60) {
    prediction = "BEARISH";
    confidence_score = Math.min(95, Math.round(negative_pct + (total > 10 ? 10 : total)));
    prediction_reason = `${negative_pct}% of ${total} WSB posts mentioning this ticker are negative. Bearish sentiment dominates on WallStreetBets.`;
  } else if (positive_pct > negative_pct + 15) {
    prediction = "BULLISH";
    confidence_score = Math.round((positive_pct - negative_pct) * 0.8);
    prediction_reason = `Positive sentiment (${positive_pct}%) outweighs negative (${negative_pct}%) in ${total} WSB mentions. Leaning bullish.`;
  } else if (negative_pct > positive_pct + 15) {
    prediction = "BEARISH";
    confidence_score = Math.round((negative_pct - positive_pct) * 0.8);
    prediction_reason = `Negative sentiment (${negative_pct}%) outweighs positive (${positive_pct}%) in ${total} WSB mentions. Leaning bearish.`;
  } else {
    prediction = "NEUTRAL";
    confidence_score = Math.round(neutral_pct * 0.6);
    prediction_reason = `Mixed sentiment across ${total} WSB posts (${positive_pct}% positive, ${negative_pct}% negative). No clear directional signal.`;
  }

  return { prediction, confidence_score, prediction_reason };
}

export function getOverallSentimentSummary(): SentimentBreakdown & { last_updated: string } {
  const posts = loadWsbData();
  const breakdown = computeSentiment(posts);
  return {
    ...breakdown,
    last_updated: new Date().toISOString(),
  };
}

export function getTopTickers(n = 10): Array<{
  ticker: string;
  mention_count: number;
  dominant_sentiment: string;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
}> {
  const posts = loadWsbData();
  const tickerMap = new Map<string, WsbPost[]>();

  for (const post of posts) {
    if (!post.ticker) continue;
    const t = post.ticker.toUpperCase();
    if (!tickerMap.has(t)) tickerMap.set(t, []);
    tickerMap.get(t)!.push(post);
  }

  const result = [];
  for (const [ticker, tPosts] of tickerMap.entries()) {
    const s = computeSentiment(tPosts);
    let dominant = "Neutral";
    if (s.positive >= s.negative && s.positive >= s.neutral) dominant = "Positive";
    else if (s.negative >= s.positive && s.negative >= s.neutral) dominant = "Negative";
    result.push({
      ticker,
      mention_count: tPosts.length,
      dominant_sentiment: dominant,
      positive_pct: s.positive_pct,
      negative_pct: s.negative_pct,
      neutral_pct: s.neutral_pct,
    });
  }

  return result
    .sort((a, b) => b.mention_count - a.mention_count)
    .slice(0, n);
}
