-- Dashboard sparkline views: one row per indicator, series aggregated into arrays.
--
-- The dashboard read v_onchain_series whole. That view holds ~11k rows and
-- PostgREST caps a response at max_rows = 1000; ordered by indicator_id the
-- first 1,000 rows were all `supply`, which is not on the dashboard, so every
-- on-chain sparkline drew nothing. Aggregating to one row per key keeps the
-- response at the number of indicators however long history grows.
--
-- v_onchain_series and v_indicator_series are untouched: the findings engine,
-- the MVRV/ETF views and the BTC price fallback read them with key filters.
-- Spec: docs/features/web-progressive-loading/spec.md §3.

-- One row per on-chain indicator: its last 365 current observations, oldest → newest.
-- Served by uq_onchain_obs_current (indicator_id, observed_at) WHERE is_current.
create or replace view public.v_onchain_sparkline
with (security_invoker = true) as
select
  i.id        as indicator_id,
  i.key,
  i.short_label,
  array_agg(o.observed_at order by o.observed_at) as observed_at,
  array_agg(o.value       order by o.observed_at) as value
from public.onchain_indicators i
join lateral (
  select observed_at, value
  from public.onchain_observations
  where indicator_id = i.id and is_current
  order by observed_at desc
  limit 365
) o on true
group by i.id, i.key, i.short_label;

-- One row per macro indicator: full current history (20–194 points today), oldest → newest.
-- No window: these are monthly/weekly series and the sparklines already show full history.
create or replace view public.v_indicator_sparkline
with (security_invoker = true) as
select
  o.indicator_id,
  i.short_label,
  array_agg(o.period_date order by o.period_date) as period_date,
  array_agg(o.value       order by o.period_date) as value,
  array_agg(o.released_at order by o.period_date) as released_at
from public.indicator_observations o
join public.economic_indicators i on i.id = o.indicator_id
where o.is_current
group by o.indicator_id, i.short_label;
