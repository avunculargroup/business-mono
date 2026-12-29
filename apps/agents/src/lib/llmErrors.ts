// Classifiers for LLM provider errors. Kept duck-typed (no import of the AI SDK
// error class) so they can be exercised with plain objects in tests and stay
// resilient to the error not being an `APICallError` instance.

function asRecord(err: unknown): Record<string, unknown> | null {
  return typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
}

/** Collects the human-readable text an error might carry the limit phrase in. */
function errorText(err: unknown): string {
  const rec = asRecord(err);
  if (!rec) return typeof err === 'string' ? err : '';
  const parts: string[] = [];
  if (typeof rec['message'] === 'string') parts.push(rec['message']);
  if (typeof rec['responseBody'] === 'string') parts.push(rec['responseBody']);
  return parts.join(' ');
}

/**
 * True when the error is an OpenRouter key/credit limit rejection — a 403 whose
 * body reads "Key limit exceeded". These are non-retryable: the key itself is
 * out of budget, so the only recovery is a different provider/key.
 */
export function isKeyLimitError(err: unknown): boolean {
  const rec = asRecord(err);
  if (!rec) return false;
  if (rec['statusCode'] !== 403) return false;
  return /key limit exceeded/i.test(errorText(err));
}

// What a provider says when the account has run out of money, as opposed to a
// passing outage. OpenRouter: a 402 "This request requires more credits, or
// fewer max_tokens" or "Insufficient credits". Anthropic: "Your credit balance
// is too low to access the Anthropic API".
const OUT_OF_CREDIT =
  /requires more credits|insufficient credits|credit balance is too low|key limit exceeded/i;

/**
 * True when a model call failed because the provider account is out of credit
 * (or the OpenRouter key is over its limit). Retrying won't help until someone
 * tops it up. Looks through `cause`, and through `lastError` and `errors` on
 * the AI SDK's retry wrapper, because the provider's error is often nested.
 */
export function isOutOfCreditError(err: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (isKeyLimitError(err)) return true;
  const rec = asRecord(err);
  if (!rec) return typeof err === 'string' && OUT_OF_CREDIT.test(err);
  if (rec['statusCode'] === 402) return true;
  if (OUT_OF_CREDIT.test(errorText(err))) return true;
  const nested = [rec['cause'], rec['lastError'], ...(Array.isArray(rec['errors']) ? rec['errors'] : [])];
  return nested.some((e) => e !== undefined && e !== null && isOutOfCreditError(e, depth + 1));
}
