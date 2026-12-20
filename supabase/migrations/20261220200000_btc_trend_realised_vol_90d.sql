-- ============================================================
-- 90-day realised volatility on v_btc_trend
--
-- The /prepare fact `btc_realised_vol_90d` (board paper, trustee minute and
-- investment strategy addendum templates) has pointed at an onchain indicator
-- keyed `realised_vol_90d` since September. No such indicator was ever created:
-- the only volatility series is `realized_vol_30d`, and that one is derived in
-- this view and never stored as observations. So every pack built from those
-- templates listed realised volatility as "not available".
--
-- This adds the 90-day figure beside the 30-day one, computed the same way:
-- sample stddev of 90 daily log returns of the BTC/USD close × √365 × 100,
-- emitted once 90 returns exist. The fact registry reads it from here.
--
-- CREATE OR REPLACE keeps the existing columns, names and types exactly as
-- 20260708000000 defined them, and appends the new column last, so
-- v_btc_trend_metrics and v_onchain_dashboard, which depend on this view, do
-- not need dropping. CREATE OR REPLACE resets view options, so
-- security_invoker is restated (see 20261003010000).
-- ============================================================

CREATE OR REPLACE VIEW v_btc_trend WITH (security_invoker = true) AS
WITH px AS (
  SELECT o.observed_at, o.value AS close
  FROM onchain_observations o
  JOIN onchain_indicators i ON i.id = o.indicator_id
  WHERE i.key = 'btc_price_usd' AND o.is_current = true
),
base AS (
  SELECT
    observed_at,
    close,
    AVG(close) OVER w50   AS ma_50d,
    COUNT(*)   OVER w50   AS n50,
    AVG(close) OVER w200  AS ma_200d,
    COUNT(*)   OVER w200  AS n200,
    AVG(close) OVER w200w AS ma_200w,
    COUNT(*)   OVER w200w AS n200w,
    MAX(close) OVER (ORDER BY observed_at ROWS UNBOUNDED PRECEDING) AS running_high,
    LN(close / NULLIF(LAG(close) OVER (ORDER BY observed_at), 0))   AS log_ret,
    GREATEST(close - LAG(close) OVER (ORDER BY observed_at), 0)     AS gain,
    GREATEST(LAG(close) OVER (ORDER BY observed_at) - close, 0)     AS loss
  FROM px
  WINDOW
    w50   AS (ORDER BY observed_at ROWS BETWEEN 49   PRECEDING AND CURRENT ROW),
    w200  AS (ORDER BY observed_at ROWS BETWEEN 199  PRECEDING AND CURRENT ROW),
    w200w AS (ORDER BY observed_at ROWS BETWEEN 1399 PRECEDING AND CURRENT ROW)
),
smoothed AS (
  SELECT
    base.*,
    STDDEV_SAMP(log_ret) OVER w30 AS sd30,
    COUNT(log_ret)       OVER w30 AS nret30,
    STDDEV_SAMP(log_ret) OVER w90 AS sd90,
    COUNT(log_ret)       OVER w90 AS nret90,
    AVG(gain) OVER w14 AS avg_gain,
    AVG(loss) OVER w14 AS avg_loss,
    COUNT(gain) OVER w14 AS nchg
  FROM base
  WINDOW
    w30 AS (ORDER BY observed_at ROWS BETWEEN 29 PRECEDING AND CURRENT ROW),
    w90 AS (ORDER BY observed_at ROWS BETWEEN 89 PRECEDING AND CURRENT ROW),
    w14 AS (ORDER BY observed_at ROWS BETWEEN 13 PRECEDING AND CURRENT ROW)
)
SELECT
  observed_at,
  close,
  CASE WHEN n50   >= 50   THEN ma_50d  END AS ma_50d,
  CASE WHEN n200  >= 200  THEN ma_200d END AS ma_200d,
  CASE WHEN n200w >= 1400 THEN ma_200w END AS ma_200w,
  CASE WHEN n200  >= 200  THEN close / NULLIF(ma_200d, 0) END AS mayer_multiple,
  CASE WHEN n50 >= 50 AND n200 >= 200
       THEN ((ma_50d / NULLIF(ma_200d, 0)) - 1) * 100 END           AS ma_cross_spread_pct,
  CASE WHEN n50 >= 50 AND n200 >= 200
       THEN CASE WHEN ma_50d >= ma_200d THEN 1 ELSE 0 END END        AS above_200d,
  CASE WHEN nret30 >= 30 THEN (sd30 * SQRT(365) * 100)::numeric END  AS realized_vol_30d,
  CASE
    WHEN nchg >= 14 AND avg_loss > 0 THEN 100 - (100 / (1 + (avg_gain / avg_loss)))
    WHEN nchg >= 14 AND avg_loss = 0 AND avg_gain > 0 THEN 100
    WHEN nchg >= 14 AND avg_loss = 0 AND avg_gain = 0 THEN 50
  END                                                                AS rsi_14,
  CASE WHEN running_high > 0 THEN ((close - running_high) / running_high) * 100 END AS drawdown_pct,
  CASE WHEN nret90 >= 90 THEN (sd90 * SQRT(365) * 100)::numeric END  AS realized_vol_90d
FROM smoothed
ORDER BY observed_at;
