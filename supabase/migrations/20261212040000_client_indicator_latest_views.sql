-- Minute: the latest observation of each indicator, the one before it, and the
-- change between them.
--
-- One row per series, so the Brief and /indicators stop reading full histories
-- to print one figure. The change is computed here rather than in the app:
-- the browser never does arithmetic on a served figure, and a derivation done
-- in a view is one place to review.
--
-- "Previous" is the current observation immediately before the latest one,
-- whatever the cadence, so a daily price and a quarterly print mean the same
-- thing by it. Null when only one observation is held.
--
-- security_invoker: a Minute subscriber reads these through the existing
-- *_client_read policies on the four underlying tables; no new policy.
-- Spec: docs/features/client-app/indicator-change-spec.md

-- On-chain. Served by uq_onchain_obs_current (indicator_id, observed_at) WHERE is_current.
create or replace view public.v_client_onchain_latest
with (security_invoker = true) as
select
  i.key,
  i.name,
  i.short_label,
  i.unit,
  i.decimals,
  i.provider,
  i.poll_frequency,
  l.observed_at as latest_at,
  l.value       as latest_value,
  p.observed_at as previous_at,
  p.value       as previous_value,
  l.value - p.value as change
from public.onchain_indicators i
join lateral (
  select observed_at, value
  from public.onchain_observations
  where indicator_id = i.id and is_current
  order by observed_at desc
  limit 1
) l on true
left join lateral (
  select observed_at, value
  from public.onchain_observations
  where indicator_id = i.id and is_current and observed_at < l.observed_at
  order by observed_at desc
  limit 1
) p on true
where i.is_active and i.is_displayed;

-- Macro. Keyed by short_label: the adapter derives the `macro:` metric key, so
-- the slug rule stays in one place. Served by idx_indicator_obs_period.
create or replace view public.v_client_indicator_latest
with (security_invoker = true) as
select
  i.short_label,
  i.name,
  i.unit,
  i.decimals,
  i.provider,
  i.period_granularity,
  l.period_date as latest_at,
  l.value       as latest_value,
  p.period_date as previous_at,
  p.value       as previous_value,
  l.value - p.value as change
from public.economic_indicators i
join lateral (
  select period_date, value
  from public.indicator_observations
  where indicator_id = i.id and is_current
  order by period_date desc, released_at desc
  limit 1
) l on true
left join lateral (
  select period_date, value
  from public.indicator_observations
  where indicator_id = i.id and is_current and period_date < l.period_date
  order by period_date desc, released_at desc
  limit 1
) p on true
where i.is_active;
