/**
 * Every email a Minute subscriber receives, on one layout (`layout.ts`).
 * Renderers only: nothing here sends, stores a preference or knows an address.
 */
export {
  MINUTE_EMAIL_COLOURS,
  MINUTE_ORIGIN,
  MINUTE_SENDER,
  tagEmailLink,
  type MinuteEmail,
} from './layout.js';
export { MINUTE_AUTH_TEMPLATES, renderMinuteAuthTemplate, type MinuteAuthTemplate } from './auth.js';
export { renderMinuteInvitation, type MinuteInvitationInput } from './invitation.js';
export {
  renderMinuteWeeklySummary,
  WEEKLY_HEADLINE_LIMIT,
  type MinuteFindingLink,
  type MinuteWeeklySummaryInput,
} from './weekly.js';
export { ALERT_HEADLINE_LIMIT, renderMinuteDailyAlert, type MinuteDailyAlertInput } from './alert.js';
export {
  renderMinuteServiceStatementNotice,
  type MinuteServiceStatementNoticeInput,
} from './serviceStatement.js';
