import { Router } from "express";
import YahooFinance from "yahoo-finance2";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const yahooFinance = new (YahooFinance as any)({ suppressNotices: ["yahooSurvey"] });
import {
  findPostsForTicker,
  computeSentiment,
  computePrediction,
  getOverallSentimentSummary,
  getTopTickers,
  loadTickerPrices,
} from "../lib/wsb-data";

const router = Router();

router.get("/stocks/search", async (req, res) => {
  const q = String(req.query.q || "").trim().toUpperCase();
  if (!q || q.length < 1) return res.json([]);
  try {
    const result = await (yahooFinance as any).search(q, { newsCount: 0, quotesCount: 8 });
    const quotes = (result?.quotes ?? []) as Record<string, unknown>[];
    const suggestions = quotes
      .filter((r) => r.symbol && (r.quoteType === "EQUITY" || r.quoteType === "ETF"))
      .slice(0, 8)
      .map((r) => ({
        ticker: String(r.symbol ?? ""),
        name: String(r.shortname ?? r.longname ?? r.symbol ?? ""),
        exchange: r.exchDisp ? String(r.exchDisp) : null,
        type: r.quoteType ? String(r.quoteType) : null,
      }));
    return res.json(suggestions);
  } catch (err) {
    req.log.warn({ err, q }, "Stock search failed");
    return res.json([]);
  }
});

router.get("/stocks/analyze/:ticker", async (req, res) => {
  const ticker = (req.params.ticker || "").toUpperCase().trim();
  if (!ticker) {
    return res.status(400).json({ error: "Ticker is required" });
  }

  try {
    const posts = findPostsForTicker(ticker);
    const sentiment = computeSentiment(posts);
    const { prediction, confidence_score, prediction_reason } = computePrediction(sentiment, posts.length);

    let stockInfo: {
      ticker: string; name: string;
      sector: string | null; industry: string | null;
      current_price: number | null; previous_close: number | null;
      price_change: number | null; price_change_pct: number | null;
      market_cap: number | null; week_52_high: number | null; week_52_low: number | null;
      description: string | null;
      day_high: number | null; day_low: number | null;
      open: number | null; volume: number | null; avg_volume: number | null;
      pe_ratio: number | null; eps: number | null;
      dividend_yield: number | null; exchange: string | null;
    } = {
      ticker, name: ticker,
      sector: null, industry: null,
      current_price: null, previous_close: null,
      price_change: null, price_change_pct: null,
      market_cap: null, week_52_high: null, week_52_low: null,
      description: null,
      day_high: null, day_low: null,
      open: null, volume: null, avg_volume: null,
      pe_ratio: null, eps: null,
      dividend_yield: null, exchange: null,
    };

    let priceHistory: Array<{ date: string; open: number | null; high: number | null; low: number | null; close: number | null; volume: number | null }> = [];

    try {
      const period1 = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      const period2 = new Date().toISOString().split("T")[0];

      const [quote, chartResult] = await Promise.all([
        yahooFinance.quote(ticker),
        ((yahooFinance as any).chart(ticker, { period1, period2, interval: "1d" }) as Promise<unknown>).catch(() => null),
      ]);

      if (quote) {
        const q = quote as Record<string, unknown>;
        stockInfo = {
          ticker,
          name: (q.longName as string) || (q.shortName as string) || ticker,
          sector: (q.sector as string) || null,
          industry: (q.industry as string) || null,
          current_price: (q.regularMarketPrice as number) || null,
          previous_close: (q.regularMarketPreviousClose as number) || null,
          price_change: (q.regularMarketChange as number) || null,
          price_change_pct: (q.regularMarketChangePercent as number) || null,
          market_cap: (q.marketCap as number) || null,
          week_52_high: (q.fiftyTwoWeekHigh as number) || null,
          week_52_low: (q.fiftyTwoWeekLow as number) || null,
          description: null,
          // extra fields
          day_high: (q.regularMarketDayHigh as number) || null,
          day_low: (q.regularMarketDayLow as number) || null,
          open: (q.regularMarketOpen as number) || null,
          volume: (q.regularMarketVolume as number) || null,
          avg_volume: (q.averageDailyVolume3Month as number) || null,
          pe_ratio: (q.trailingPE as number) || null,
          eps: (q.epsTrailingTwelveMonths as number) || null,
          dividend_yield: (q.dividendYield as number) || null,
          exchange: (q.fullExchangeName as string) || (q.exchange as string) || null,
        };
      }

      const quotes: unknown[] = (chartResult as any)?.quotes ?? [];
      priceHistory = quotes
        .filter((h: unknown) => h != null)
        .map((h: unknown) => {
          const r = h as Record<string, unknown>;
          return {
            date: String(r.date instanceof Date ? r.date.toISOString().split("T")[0] : r.date),
            open: typeof r.open === "number" ? r.open : null,
            high: typeof r.high === "number" ? r.high : null,
            low: typeof r.low === "number" ? r.low : null,
            close: typeof r.close === "number" ? r.close : null,
            volume: typeof r.volume === "number" ? r.volume : null,
          };
        })
        .filter((h) => h.close !== null);
    } catch (e) {
      req.log.warn({ ticker, err: e }, "Yahoo Finance fetch failed, continuing without live data");
    }

    const finalPrediction = prediction;
    const finalConfidence = confidence_score;
    const finalReason = prediction_reason;
    const dataSource = posts.length > 0 ? "wsb_data" : "no_data";

    const evidencePosts: Array<{
      post_id: string;
      title: string;
      sentiment: string;
      score: number;
      num_comments: number;
      date_utc: string;
      url: string;
      flair: string;
      classification_method: string;
    }> = posts
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((p) => ({
        post_id: p.post_id,
        title: p.title,
        sentiment: p.sentiment === "Negitive" ? "Negative" : p.sentiment,
        score: p.score,
        num_comments: p.num_comments,
        date_utc: p.date_utc,
        url: p.url,
        flair: p.flair,
        classification_method: p.classification_method,
      }));

    return res.json({
      ticker,
      prediction: finalPrediction,
      confidence_score: finalConfidence,
      prediction_reason: finalReason,
      sentiment,
      stock_info: stockInfo,
      price_history: priceHistory,
      evidence_posts: evidencePosts,
      data_source: dataSource,
      mentions_found: posts.length,
    });
  } catch (err) {
    req.log.error({ err, ticker }, "Error analyzing stock");
    return res.status(500).json({ error: "Failed to analyze ticker" });
  }
});

router.get("/stocks/trending", async (req, res) => {
  try {
    const topTickers = getTopTickers(15);
    const tickerPrices = loadTickerPrices();
    const priceMap = new Map<string, Record<string, unknown>>();
    for (const row of tickerPrices) {
      if (row.ticker) priceMap.set(String(row.ticker).toUpperCase(), row as Record<string, unknown>);
    }

    const result = topTickers.map((t) => {
      const priceData = priceMap.get(t.ticker);
      return {
        ticker: t.ticker,
        mention_count: t.mention_count,
        dominant_sentiment: t.dominant_sentiment,
        positive_pct: t.positive_pct,
        negative_pct: t.negative_pct,
        neutral_pct: t.neutral_pct,
        current_price: priceData ? parseFloat(String(priceData.current_price)) || null : null,
        price_change_pct: priceData ? parseFloat(String(priceData.price_change_pct)) || null : null,
      };
    });

    return res.json(result);
  } catch (err) {
    req.log.error({ err }, "Error fetching trending stocks");
    return res.status(500).json({ error: "Failed to fetch trending stocks" });
  }
});

router.get("/stocks/preloaded", async (req, res) => {
  try {
    const tickerPrices = loadTickerPrices();
    const result = tickerPrices
      .filter((row) => row.ticker && String(row.ticker).toUpperCase() !== "SPX")
      .slice(0, 12)
      .map((row) => ({
        ticker: String(row.ticker || ""),
        name: String(row.name || row.ticker || ""),
        current_price: row.current_price ? parseFloat(String(row.current_price)) : null,
        price_change_pct: row.price_change_pct ? parseFloat(String(row.price_change_pct)) : null,
        sector: row.sector ? String(row.sector) : null,
      }));

    return res.json(result);
  } catch (err) {
    req.log.error({ err }, "Error fetching preloaded tickers");
    return res.status(500).json({ error: "Failed to fetch preloaded tickers" });
  }
});

router.get("/stocks/sentiment-summary", (req, res) => {
  try {
    const summary = getOverallSentimentSummary();
    return res.json(summary);
  } catch (err) {
    req.log.error({ err }, "Error fetching sentiment summary");
    return res.status(500).json({ error: "Failed to fetch sentiment summary" });
  }
});

export default router;
