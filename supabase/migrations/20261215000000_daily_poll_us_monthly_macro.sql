-- Poll US CPI, US M2 and Philly Fed manufacturing daily.
--
-- 'weekly' polls only on Mondays (isDue in runIndicatorPoll.ts), so a new
-- monthly print could sit up to six days before it landed. FRED requests
-- are free, so poll these every run, as the ABS monthly series do.
UPDATE economic_indicators
SET poll_frequency = 'daily'
WHERE provider = 'fred'
  AND provider_series_code IN ('CPIAUCSL', 'M2SL', 'GACDFSA066MSFRBPHI')
  AND poll_frequency = 'weekly';
