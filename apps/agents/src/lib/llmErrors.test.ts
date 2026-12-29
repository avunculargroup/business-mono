import { describe, it, expect } from 'vitest';
import { isKeyLimitError, isOutOfCreditError } from './llmErrors.js';

describe('isKeyLimitError', () => {
  it('matches a 403 with the OpenRouter key-limit message', () => {
    expect(
      isKeyLimitError({
        statusCode: 403,
        message: 'Key limit exceeded (total limit). Manage it using https://openrouter.ai/...',
      }),
    ).toBe(true);
  });

  it('matches when the phrase is only in the responseBody', () => {
    expect(
      isKeyLimitError({
        statusCode: 403,
        message: 'Forbidden',
        responseBody: '{"error":{"message":"Key limit exceeded (total limit)","code":403}}',
      }),
    ).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(isKeyLimitError({ statusCode: 403, message: 'KEY LIMIT EXCEEDED' })).toBe(true);
  });

  it('does not match a 403 without the phrase', () => {
    expect(isKeyLimitError({ statusCode: 403, message: 'Forbidden' })).toBe(false);
  });

  it('does not match a 429 rate-limit error', () => {
    expect(isKeyLimitError({ statusCode: 429, message: 'Key limit exceeded' })).toBe(false);
  });

  it('does not match a plain Error', () => {
    expect(isKeyLimitError(new Error('Key limit exceeded'))).toBe(false);
  });

  it('handles null/undefined/non-objects', () => {
    expect(isKeyLimitError(null)).toBe(false);
    expect(isKeyLimitError(undefined)).toBe(false);
    expect(isKeyLimitError('Key limit exceeded')).toBe(false);
  });
});

describe('isOutOfCreditError', () => {
  it("matches OpenRouter's 402 when the account can't afford the request", () => {
    expect(
      isOutOfCreditError({
        statusCode: 402,
        message:
          'This request requires more credits, or fewer max_tokens. You requested up to 16384 tokens, but can only afford 351.',
      }),
    ).toBe(true);
  });

  it('matches the same message on a plain Error', () => {
    expect(isOutOfCreditError(new Error('This request requires more credits, or fewer max_tokens.'))).toBe(true);
  });

  it("matches Anthropic's low credit balance message", () => {
    expect(
      isOutOfCreditError({
        statusCode: 400,
        message: 'Your credit balance is too low to access the Anthropic API.',
      }),
    ).toBe(true);
  });

  it('matches the OpenRouter key-limit 403', () => {
    expect(isOutOfCreditError({ statusCode: 403, message: 'Key limit exceeded (total limit)' })).toBe(true);
  });

  it('finds the error nested in a retry wrapper', () => {
    const inner = { statusCode: 402, message: 'Payment Required' };
    expect(isOutOfCreditError({ message: 'Failed after 3 attempts', lastError: inner, errors: [inner] })).toBe(true);
    expect(isOutOfCreditError(new Error('wrapped', { cause: inner }))).toBe(true);
  });

  it('does not match a rate limit, an outage or a bad request', () => {
    expect(isOutOfCreditError({ statusCode: 429, message: 'Rate limit exceeded' })).toBe(false);
    expect(isOutOfCreditError({ statusCode: 503, message: 'Service unavailable' })).toBe(false);
    expect(isOutOfCreditError(new Error('Invalid JSON in response'))).toBe(false);
    expect(isOutOfCreditError(null)).toBe(false);
  });
});
