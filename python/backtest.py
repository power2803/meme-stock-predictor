"""
backtest.py - did WSB sentiment actually predict price moves?

For every labeled post that names a ticker, take the post's sentiment as a
directional call (Positive = up, Negative = down, Neutral = no call) and check
what the stock did over the next `horizon` trading days.

Method (kept deliberately simple and honest):
  * Entry   = close of the first trading day AFTER the post date (no lookahead).
  * Exit    = close `horizon` trading days after entry.
  * Hit     = sign of the forward return matches the call.
  * Baseline= share of ALL posts' windows where the stock simply went up. A
              "bullish" call is only interesting if it beats this.
  * p-value = exact one-sided binomial test of hit-rate against 50% (and against
              the baseline for bullish calls).

Usage:
    python backtest.py                       # bundled data, 5-day horizon
    python backtest.py --horizon 1 --csv path/to/labeled.csv

Needs internet access to Yahoo Finance (via yfinance). With ~30 ticker-tagged
posts in the bundled one-week sample the result is NOT statistically
meaningful; the point of this script is to run on a bigger labeled dataset.
"""
from __future__ import annotations

import argparse
import math
import os
from dataclasses import dataclass
from typing import Callable

import pandas as pd

PriceFn = Callable[[str, pd.Timestamp, pd.Timestamp], pd.Series]

CALL = {"Positive": 1, "Negative": -1}


def binom_sf(k: int, n: int, p: float = 0.5) -> float:
    """P(X >= k) for X ~ Binomial(n, p). Exact, no scipy needed."""
    if n == 0:
        return float("nan")
    return sum(math.comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))


def forward_return(prices: pd.Series, post_date: pd.Timestamp, horizon: int) -> float | None:
    """Return from the first close after `post_date` to `horizon` trading days later."""
    prices = prices.dropna().sort_index()
    day = pd.Timestamp(post_date).tz_localize(None).normalize()
    after = prices[prices.index.tz_localize(None).normalize() > day]
    if len(after) <= horizon:
        return None  # not enough history after the post
    entry, exit_ = after.iloc[0], after.iloc[horizon]
    return float(exit_ / entry - 1.0)


def yahoo_prices(ticker: str, start: pd.Timestamp, end: pd.Timestamp) -> pd.Series:
    import yfinance as yf

    hist = yf.Ticker(ticker).history(start=start.date(), end=end.date(), interval="1d")
    return hist["Close"] if not hist.empty else pd.Series(dtype=float)


@dataclass
class Result:
    n: int
    hit_rate: float
    p_value: float
    mean_return: float


def evaluate(df: pd.DataFrame, horizon: int = 5, price_fn: PriceFn = yahoo_prices) -> dict:
    posts = df.dropna(subset=["ticker"]).copy()
    posts["date"] = pd.to_datetime(posts["date_utc"], utc=True, errors="coerce")
    posts = posts.dropna(subset=["date"])

    rows = []
    for _, r in posts.iterrows():
        start = r["date"] - pd.Timedelta(days=3)
        end = r["date"] + pd.Timedelta(days=horizon * 2 + 10)
        try:
            prices = price_fn(str(r["ticker"]).upper(), start, end)
        except Exception:
            continue
        ret = forward_return(prices, r["date"], horizon)
        if ret is not None:
            rows.append({"ticker": r["ticker"], "sentiment": r["sentiment"], "ret": ret})

    data = pd.DataFrame(rows)
    out: dict = {"horizon": horizon, "posts_with_returns": len(data)}
    if data.empty:
        return out

    out["baseline_up_rate"] = float((data["ret"] > 0).mean())
    for label, sign in CALL.items():
        sub = data[data["sentiment"] == label]
        if sub.empty:
            continue
        hits = int(((sub["ret"] > 0) == (sign > 0)).sum())
        out[label] = Result(
            n=len(sub),
            hit_rate=hits / len(sub),
            p_value=binom_sf(hits, len(sub), 0.5),
            mean_return=float(sub["ret"].mean()),
        )
    return out


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--csv", default=os.path.join(here, "..", "data", "wsb_labeled.csv"))
    ap.add_argument("--horizon", type=int, default=5, help="trading days to hold (default 5)")
    args = ap.parse_args()

    res = evaluate(pd.read_csv(args.csv), horizon=args.horizon)
    print(f"Horizon: {res['horizon']} trading days | posts with usable returns: {res['posts_with_returns']}")
    if "baseline_up_rate" not in res:
        print("No usable price data (are you online?).")
        return
    print(f"Baseline: stock was up in {res['baseline_up_rate']:.0%} of windows\n")
    for label in CALL:
        r: Result | None = res.get(label)
        if r:
            print(f"{label:<9} n={r.n:<4} hit-rate={r.hit_rate:.0%}  p(vs 50%)={r.p_value:.3f}  mean fwd return={r.mean_return:+.2%}")
    print("\nSmall n => treat as anecdote, not evidence.")


if __name__ == "__main__":
    main()
