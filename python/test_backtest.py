import pandas as pd
import pytest

from backtest import binom_sf, evaluate, forward_return


def series(values, start="2026-06-01"):
    idx = pd.bdate_range(start, periods=len(values))
    return pd.Series(values, index=idx, dtype=float)


def test_binom_sf_matches_known_values():
    assert binom_sf(0, 10) == pytest.approx(1.0)
    assert binom_sf(10, 10) == pytest.approx(0.5**10)
    assert binom_sf(5, 10) == pytest.approx(0.623046875)


def test_forward_return_uses_next_trading_day_as_entry():
    # Mon 1 Jun .. ; post on Mon -> entry is Tue's close (110), exit 1 day later (121)
    s = series([100, 110, 121, 100])
    assert forward_return(s, pd.Timestamp("2026-06-01", tz="UTC"), 1) == pytest.approx(0.10)


def test_forward_return_none_without_enough_history():
    s = series([100, 110])
    assert forward_return(s, pd.Timestamp("2026-06-01", tz="UTC"), 5) is None


def test_evaluate_scores_calls_against_known_prices():
    df = pd.DataFrame(
        {
            "ticker": ["UP", "UP", "DOWN"],
            "sentiment": ["Positive", "Negative", "Negative"],
            "date_utc": ["2026-06-01 15:00:00+00:00"] * 3,
        }
    )
    prices = {
        "UP": series([100, 100, 105, 110, 115, 120, 125, 130]),
        "DOWN": series([100, 100, 95, 90, 85, 80, 75, 70]),
    }
    res = evaluate(df, horizon=3, price_fn=lambda t, a, b: prices[t])
    assert res["posts_with_returns"] == 3
    assert res["Positive"].hit_rate == 1.0          # UP went up
    assert res["Negative"].n == 2
    assert res["Negative"].hit_rate == 0.5          # wrong on UP, right on DOWN
    assert res["baseline_up_rate"] == pytest.approx(2 / 3)
