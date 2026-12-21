import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSentiment, computePrediction, findPostsForTicker, loadWsbData } from "./wsb-data.ts";

const post = (sentiment: string) => ({
  post_id: "x", title: "t", body: "", flair: "", score: 1, num_comments: 0,
  upvote_ratio: 1, date_utc: "", url: "", ticker: "", sentiment, classification_method: "",
});

test("computeSentiment counts labels, including the 'Negitive' typo in the source data", () => {
  const s = computeSentiment([post("Positive"), post("Negative"), post("Negitive"), post("Neutral")]);
  assert.equal(s.total, 4);
  assert.equal(s.positive, 1);
  assert.equal(s.negative, 2);
  assert.equal(s.neutral, 1);
  assert.equal(s.negative_pct, 50);
});

test("computeSentiment on no posts returns zeros", () => {
  assert.equal(computeSentiment([]).total, 0);
});

test("computePrediction: no mentions is NEUTRAL with 0 confidence", () => {
  const p = computePrediction(computeSentiment([]), 0);
  assert.equal(p.prediction, "NEUTRAL");
  assert.equal(p.confidence_score, 0);
});

test("computePrediction: strongly positive posts are BULLISH", () => {
  const posts = Array.from({ length: 5 }, () => post("Positive"));
  const p = computePrediction(computeSentiment(posts), posts.length);
  assert.equal(p.prediction, "BULLISH");
  assert.ok(p.confidence_score <= 95);
});

test("computePrediction: strongly negative posts are BEARISH", () => {
  const posts = Array.from({ length: 5 }, () => post("Negative"));
  assert.equal(computePrediction(computeSentiment(posts), 5).prediction, "BEARISH");
});

test("computePrediction: mixed sentiment is NEUTRAL", () => {
  const posts = [post("Positive"), post("Negative"), post("Neutral"), post("Neutral")];
  assert.equal(computePrediction(computeSentiment(posts), 4).prediction, "NEUTRAL");
});

test("bundled dataset loads and has posts for at least one ticker", () => {
  const all = loadWsbData();
  assert.ok(all.length > 200);
  const ticker = all.find((p) => p.ticker)?.ticker;
  assert.ok(ticker);
  assert.ok(findPostsForTicker(ticker!).length > 0);
});
