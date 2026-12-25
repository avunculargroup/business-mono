/**
 * Whether a figure is past due, from its age and the cadence its series declares.
 *
 * A figure is dated by the period it describes, not by when it was published.
 * Daily on-chain and market figures land a day later and skip weekends; monthly
 * prints are dated by period start and published weeks after it ends (US M2 for
 * October lands at the end of November). So the newest figure is routinely more
 * than one cadence old while every feed is healthy. The allowance covers that
 * publication lag, so the warning tone means a feed has actually stopped:
 * flagging every monthly series would train the reader to ignore the colour.
 */
export function publicationAllowanceDays(expectedCadenceDays: number): number {
  if (expectedCadenceDays <= 1) return 3; // next-day sources across a long weekend
  if (expectedCadenceDays <= 7) return 7;
  return expectedCadenceDays + 40; // the next period, plus its release lag
}

export function isPastDue(ageDays: number, expectedCadenceDays: number | undefined): boolean {
  if (expectedCadenceDays === undefined) return false;
  return ageDays > expectedCadenceDays + publicationAllowanceDays(expectedCadenceDays);
}
