import { describe, it, expect, vi, beforeEach } from 'vitest';

// The scorer builds its Agent internally, so stub the class and capture the
// scope key handed to stepRequestContext.
const generateMock = vi.fn();
const stepRequestContextMock = vi.fn((key: string) => ({ key }));

vi.mock('@mastra/core/agent', () => ({
  Agent: class {
    generate = generateMock;
  },
}));
vi.mock('../config/model.js', () => ({
  dynamicModelFor: vi.fn(() => vi.fn()),
  stepRequestContext: stepRequestContextMock,
}));

const {
  composeRelevanceScore, deriveFlags, RUBRIC_VERSION, scoreNewsItem, RUBRIC_SCOPE_KEY,
  rubricOutputSchema, MAX_TOPICS, retryNote, flagsFromBooleans,
  RUBRIC_OUTPUT_EXAMPLE, RUBRIC_MAX_OUTPUT_TOKENS,
} = await import('./newsRubric.js');

describe('composeRelevanceScore', () => {
  it('weights material 0.5, novelty 0.3, citation 0.2', () => {
    // 0.70×0.5 + 0.60×0.3 + 0.80×0.2 = 0.69 (no rounding boundary)
    expect(composeRelevanceScore({ material: 0.7, novelty: 0.6, citation: 0.8 })).toBe(0.69);
  });

  it('a high-material item dominated by the 0.5 weight', () => {
    // 0.90×0.5 + 0.60×0.3 + 0.50×0.2 = 0.73
    expect(composeRelevanceScore({ material: 0.9, novelty: 0.6, citation: 0.5 })).toBe(0.73);
  });

  it('a low off-topic item scores low', () => {
    // 0.20×0.5 + 0.20×0.3 + 0.20×0.2 = 0.20
    expect(composeRelevanceScore({ material: 0.2, novelty: 0.2, citation: 0.2 })).toBe(0.2);
  });

  it('is 0 and 1 at the extremes', () => {
    expect(composeRelevanceScore({ material: 0, novelty: 0, citation: 0 })).toBe(0);
    expect(composeRelevanceScore({ material: 1, novelty: 1, citation: 1 })).toBe(1);
  });
});

describe('deriveFlags', () => {
  it('passes model flags through, deduped', () => {
    expect(deriveFlags({ material: 0.8, novelty: 0.7, citation: 0.75 }, ['compliance_implication', 'compliance_implication']))
      .toEqual(['compliance_implication']);
  });

  it('adds low_confidence_score when dimensions diverge by more than 0.5', () => {
    const flags = deriveFlags({ material: 0.9, novelty: 0.2, citation: 0.8 }, []);
    expect(flags).toContain('low_confidence_score');
  });

  it('does not add low_confidence_score at exactly 0.5 range', () => {
    expect(deriveFlags({ material: 0.9, novelty: 0.4, citation: 0.5 }, [])).toEqual([]);
  });

  it('combines a model flag with a derived one', () => {
    const flags = deriveFlags({ material: 1.0, novelty: 0.1, citation: 0.5 }, ['breaking_signal']);
    expect(flags).toEqual(['breaking_signal', 'low_confidence_score']);
  });
});

describe('RUBRIC_VERSION', () => {
  it('is pinned', () => {
    expect(RUBRIC_VERSION).toBe('v1');
  });
});

describe('scoreNewsItem model scope', () => {
  const input = {
    title: 'RBA holds',
    body: 'A long enough body to score.',
    sourceName: 'Gromen Tree Rings',
    sourceTier: 'tier_1',
    similar: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    generateMock.mockResolvedValue({
      object: {
        dimension_scores: { material: 0.8, novelty: 0.7, citation: 0.75 },
        relevance_reasoning: 'r',
        summary: 's',
        topics: ['macro'],
        suggested_curator_notes: 'n',
        flags: {},
      },
    });
  });

  it('uses the shared rubric scope by default', async () => {
    await scoreNewsItem(input);
    expect(stepRequestContextMock).toHaveBeenCalledWith(RUBRIC_SCOPE_KEY);
  });

  it('uses a caller-supplied scope key when given', async () => {
    await scoreNewsItem({ ...input, scopeKey: 'newsletterLinks.rubric_score' });
    expect(stepRequestContextMock).toHaveBeenCalledWith('newsletterLinks.rubric_score');
  });
});

// ── Output rules: the failures seen in the Railway logs on 14–15 Dec 2026 ────

// An ASIC holiday scam warning the model rightly scored as off-topic. It was
// rejected for returning no topics, and so stored with no score at all.
const offTopic = {
  dimension_scores: { material: 0.1, novelty: 0.1, citation: 0.1 },
  relevance_reasoning: 'A generic consumer scam warning with no link to any content pillar.',
  summary: 'ASIC warns Australians about fake loan scams during the holiday season.',
  topics: [] as string[],
  suggested_curator_notes: 'Not relevant to BTS; ignore.',
  flags: {},
};

describe('rubricOutputSchema topics', () => {
  it('accepts an empty topics list for an off-topic item', () => {
    expect(rubricOutputSchema.safeParse(offTopic).success).toBe(true);
  });

  it('accepts more than five topics, which the scorer then caps', () => {
    const six = { ...offTopic, topics: ['asic', 'rba', 'apra', 'austrac', 'regulation', 'payments'] };
    expect(rubricOutputSchema.safeParse(six).success).toBe(true);
  });
});

describe('scoreNewsItem output rules', () => {
  const input = {
    title: 'ASIC warns of fake loan scams',
    body: 'A long enough body to score.',
    sourceName: 'ASIC media releases',
    sourceTier: 'tier_1',
    similar: [],
  };
  const promptOf = (i: number) => generateMock.mock.calls[i]?.[0][0].content as string;

  beforeEach(() => {
    vi.clearAllMocks();
    generateMock.mockReset();
  });

  it('scores an off-topic item with no topics', async () => {
    generateMock.mockResolvedValueOnce({ object: offTopic });
    const scored = await scoreNewsItem(input);
    expect(scored).not.toBeNull();
    expect(scored!.topics).toEqual([]);
    expect(scored!.relevanceScore).toBe(0.1);
  });

  it('keeps the first five topics when the model returns more', async () => {
    const topics = ['a', 'b', 'c', 'd', 'e', 'f'];
    generateMock.mockResolvedValueOnce({ object: { ...offTopic, topics } });
    const scored = await scoreNewsItem(input);
    expect(scored!.topics).toEqual(topics.slice(0, MAX_TOPICS));
  });

  it('names the failed rule in the retry prompt', async () => {
    const validationError = 'Structured output validation failed: - summary: String must contain at least 1 character(s)';
    generateMock.mockRejectedValueOnce(new Error(validationError));
    generateMock.mockResolvedValueOnce({ object: offTopic });
    const scored = await scoreNewsItem(input);
    expect(scored).not.toBeNull();
    expect(promptOf(1)).toContain(validationError);
  });

  it('asks for short fields after a cut-off response', async () => {
    generateMock.mockRejectedValueOnce(
      new Error('Structured output was truncated because the model finished with reason "length".'),
    );
    generateMock.mockResolvedValueOnce({ object: offTopic });
    await scoreNewsItem(input);
    expect(promptOf(1)).toContain('cut off before it finished');
  });

  it('turns the flag booleans into the stored flag list', async () => {
    generateMock.mockResolvedValueOnce({
      object: { ...offTopic, flags: { compliance_implication: true, factual_uncertainty: false, tone_concern: false, breaking_signal: true } },
    });
    const scored = await scoreNewsItem(input);
    expect(scored!.flags).toEqual(['compliance_implication', 'breaking_signal']);
    expect(scored!.needsHumanReview).toBe(true);
  });

  it('scores an item whose summary and curator notes are blank', async () => {
    generateMock.mockResolvedValueOnce({ object: { ...offTopic, summary: '', suggested_curator_notes: '' } });
    const scored = await scoreNewsItem(input);
    expect(scored).not.toBeNull();
    expect(generateMock).toHaveBeenCalledTimes(1);
  });
});

// ── Output rules: the failures seen in the Railway logs on 16 Dec 2026 ───────

describe('rubricOutputSchema flags', () => {
  it('is one boolean per flag, so a flag cannot be repeated', () => {
    const shape = rubricOutputSchema.shape.flags.removeDefault().shape;
    expect(Object.keys(shape).sort()).toEqual(
      ['breaking_signal', 'compliance_implication', 'factual_uncertainty', 'tone_concern'],
    );
  });

  it('rejects the repeated-flag list that ran the model out of tokens', () => {
    const looped = { ...offTopic, flags: ['breaking_signal', 'compliance_implication', 'compliance_implication'] };
    expect(rubricOutputSchema.safeParse(looped).success).toBe(false);
  });

  it('defaults missing flags to false', () => {
    const parsed = rubricOutputSchema.parse({ ...offTopic, flags: { tone_concern: true } });
    expect(parsed.flags).toEqual({
      compliance_implication: false, factual_uncertainty: false, tone_concern: true, breaking_signal: false,
    });
    const none = rubricOutputSchema.parse({ ...offTopic, flags: undefined });
    expect(flagsFromBooleans(none.flags)).toEqual([]);
  });
});

describe('rubricOutputSchema blank text fields', () => {
  it('accepts a blank summary and blank curator notes', () => {
    expect(rubricOutputSchema.safeParse({ ...offTopic, summary: '' }).success).toBe(true);
    expect(rubricOutputSchema.safeParse({ ...offTopic, suggested_curator_notes: '' }).success).toBe(true);
  });

  it('still requires the relevance reasoning', () => {
    expect(rubricOutputSchema.safeParse({ ...offTopic, relevance_reasoning: '' }).success).toBe(false);
  });
});

describe('flagsFromBooleans', () => {
  it('returns only the true flags, in a fixed order', () => {
    expect(flagsFromBooleans({ breaking_signal: true, tone_concern: true, compliance_implication: false }))
      .toEqual(['tone_concern', 'breaking_signal']);
  });

  it('handles a missing object', () => {
    expect(flagsFromBooleans(undefined)).toEqual([]);
  });
});

describe('retryNote', () => {
  it('falls back to a plain message when no error was captured', () => {
    expect(retryNote(null)).toContain('no object returned');
  });
});

describe('RUBRIC_OUTPUT_EXAMPLE', () => {
  // The example in the system prompt is the model's only guide to key order,
  // so it must stay a valid output with every key, in schema order.
  it('is a valid rubric output', () => {
    expect(rubricOutputSchema.safeParse(RUBRIC_OUTPUT_EXAMPLE).success).toBe(true);
  });

  it('lists every key in schema order, with every flag', () => {
    expect(Object.keys(RUBRIC_OUTPUT_EXAMPLE)).toEqual(Object.keys(rubricOutputSchema.shape));
    expect(Object.keys(RUBRIC_OUTPUT_EXAMPLE.flags)).toEqual([
      'compliance_implication', 'factual_uncertainty', 'tone_concern', 'breaking_signal',
    ]);
  });
});

describe('RUBRIC_MAX_OUTPUT_TOKENS', () => {
  // The cap covers hidden reasoning as well as the JSON. At 1536 reasoning
  // crowded out the answer (cut off mid-summary, or no text at all).
  it('leaves room for reasoning before the answer', () => {
    expect(RUBRIC_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(4096);
  });

  it('still bounds a runaway', () => {
    expect(RUBRIC_MAX_OUTPUT_TOKENS).toBeLessThanOrEqual(8192);
  });
});

describe('retryNote after a cut-off response', () => {
  it('asks for the keys in order and an object that ends', () => {
    const note = retryNote('Structured output was truncated because the model finished with reason "length".');
    expect(note).toContain('cut off');
    expect(note).toContain('order shown');
    expect(note).toContain('end the object after flags');
  });

  it('treats a cut-off with no text at all the same way', () => {
    const note = retryNote('The model stopped because it reached its maximum output length before finishing. The step produced no text or tool calls; increase maxOutputTokens to leave room for the answer.');
    expect(note).toContain('cut off');
    expect(note).not.toContain('increase maxOutputTokens');
  });
});
