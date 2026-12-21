# Meme Stock Predictor

Type a ticker, get a **bullish / bearish / neutral** read based on what r/wallstreetbets was saying about it, next to a live price chart and the actual Reddit posts behind the call.

**[Live demo](https://meme-stock-predictor--power28.replit.app/)**

<img width="1470" alt="Meme Stock Predictor screenshot" src="https://github.com/user-attachments/assets/fa8b32ca-08e5-4bed-8c36-d75c3787eba8" />

## How it works

```
 r/wallstreetbets posts ──►  label each post  ──►  group by ticker  ──►  decision rule  ──►  API  ──►  React UI
   (data/wsb_labeled.csv)    flair rules + LLM       count Pos/Neg/Neu      BULLISH / BEARISH      Express     price chart,
                             judge (python/)                                / NEUTRAL + score                  sentiment, posts
```

1. **Labeling** (`python/wsb_classifier.py`): each post gets `Positive`, `Negative` or `Neutral`. Posts with a *Gain* or *Loss* flair are labeled by rule; everything else goes to an LLM judge with a few-shot prompt. The result is saved in `data/wsb_labeled.csv` (268 posts, June 1-8 2026), so **the app itself needs no API key**.
2. **Prediction** (`server/src/lib/wsb-data.ts`): for a ticker, find the posts that mention it (the ticker column, `$TICKER`, or a whole-word match), then apply a simple rule:

   | Condition | Call |
   |---|---|
   | 60%+ of posts positive | BULLISH |
   | 60%+ of posts negative | BEARISH |
   | positive leads negative by more than 15 points | leaning BULLISH |
   | negative leads positive by more than 15 points | leaning BEARISH |
   | otherwise | NEUTRAL |

   Confidence is derived from the size of the lead and the number of posts (capped at 95).
3. **Prices**: live quotes and a 30-day chart come from Yahoo Finance via [`yahoo-finance2`](https://github.com/gadicc/yahoo-finance2).
4. **UI** (`client/`): React + Vite + Tailwind + Recharts. Trending tickers, a sentiment donut, a price/volume chart, and links to the evidence posts.

If a ticker doesn't appear in the dataset, the app says so and returns NEUTRAL with 0 confidence. It does not invent a prediction.

## Run it

Requires Node 22+.

```bash
git clone https://github.com/power2803/Meme-Stock-Predicitor
cd Meme-Stock-Predicitor
npm install
npm run dev          # API on :8080, web app on http://localhost:5173
```

Production build: `npm run build && npm start` (one server serves the API and the built UI).

```bash
npm test             # unit tests for the sentiment + prediction logic
npm run typecheck
```

## Python tools

```bash
cd python
pip install -r requirements.txt
python -m pytest -q          # tests (no network, no key)
python backtest.py           # needs internet for prices, no API key
```

- **`backtest.py`** checks whether the sentiment calls actually preceded price moves: entry at the next close after a post, exit N trading days later, hit rate vs. a 50% coin flip and vs. the stock's baseline up-rate, with an exact binomial p-value. The bundled sample is too small to prove anything (see below), so run it on a bigger labeled dataset.
- **`wsb_classifier.py`** re-labels posts with an LLM. This is the only part that needs an OpenAI API key, and it has to be **your own**:

  ```bash
  cp .env.example .env     # then put your key in OPENAI_API_KEY
  ```

## Project layout

```
client/    React + Vite front end
server/    Express API (TypeScript), sentiment engine, tests
python/    LLM labeling script, backtest, tests
data/      wsb_labeled.csv (labeled posts), ticker_prices.csv (price snapshot)
docs/      OpenAPI spec for the API
```

## Limitations (read before trusting it)

- **Tiny, short dataset.** 268 posts from one week, and only about 30 of them name a specific ticker. Most tickers have 1-3 posts, so a "BULLISH 90%" can rest on a single post.
- **The thresholds are hand-picked**, not fitted to data, and the signal hasn't been validated out of sample. `backtest.py` is there to start doing that.
- **LLM labels are noisy.** WSB sarcasm and memes are hard for a model, and about 43% of the labels come from flair rules rather than reading the text.
- Sentiment of posts is not a forecast of price. Treat this as a dashboard, not a trading signal.

Credit: the labeling prompt, few-shot examples and starter dataset come from the Inspirit AI "Meme Stock Investigator" course project; the web app, prediction rule, backtest and tests were built on top of that.

*For educational purposes only; not financial advice.*
