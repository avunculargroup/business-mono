import type {
  ArtefactType,
  ClientFeedback,
  ClientSection,
  ClientWriteRepository,
  Fact,
} from '@platform/data';
import type { Json } from '@platform/db';
import type { ClientAdapterContext } from './context';

/**
 * The entire write surface of `apps/client`.
 *
 * Four methods. None accepts free text, and none can be given any: the
 * tables behind them have no column a sentence could land in. That is the
 * not-advice boundary expressed as a schema rather than as a rule anyone has to
 * remember.
 *
 * If a fifth method appears here, the question to ask is not "is this write
 * safe" but "is the boundary still architectural". It stops being architectural
 * the moment the answer depends on reviewing the caller.
 */
export function createClientWriteRepository(
  adapter: ClientAdapterContext,
): ClientWriteRepository {
  return {
    async acknowledgeDisclosure(input): Promise<void> {
      const { error } = await adapter.client.from('client_disclosures').insert({
        client_user_id: adapter.principal.userId,
        document_id: input.documentId,
        // Denormalised deliberately: versions get superseded, and the audit
        // trail has to say which text was on screen when the box was ticked.
        document_version: input.documentVersion,
        ...(input.ipAddress ? { ip_address: input.ipAddress } : {}),
      });

      // A repeat acknowledgement of a version already acknowledged is not an
      // error — a double-submit, a second tab. The unique index makes it a
      // no-op and the gate is already satisfied, so swallowing 23505 here is
      // correct rather than lenient.
      if (error && error.code !== '23505') throw error;
    },

    async recordGeneration(input: {
      templateId: string;
      templateVersion: string;
      artefactType: ArtefactType;
      factSnapshot: Fact[];
      event: 'created' | 'facts_refreshed' | 'exported';
    }): Promise<void> {
      const { error } = await adapter.client.from('prepare_generations').insert({
        account_id: adapter.principal.accountId,
        template_id: input.templateId,
        template_version: input.templateVersion,
        artefact_type: input.artefactType,
        // BTS's own market data, not the client's circumstances. What went out,
        // so that a template later found wrong can be traced to who received it
        // and what was current when they did.
        // Fact[] is structurally JSON but TypeScript will not widen a typed
        // interface to the Json index signature. The cast is the assertion that
        // a Fact holds only strings, which its own type already guarantees.
        fact_snapshot: input.factSnapshot as unknown as NonNullable<Json>,
        event: input.event,
        // Which seat, for the usage counts. The insert policy pins it to
        // auth.uid(), so this is stated rather than trusted.
        client_user_id: adapter.principal.userId,
      });

      if (error) throw error;
    },

    async recordVisit(section: ClientSection): Promise<void> {
      const { error } = await adapter.client.from('client_section_visits').insert({
        client_user_id: adapter.principal.userId,
        account_id: adapter.principal.accountId,
        section,
      });

      // One row per seat, section and day: the second open today hits the
      // unique index, and that is the dedupe working rather than a failure.
      if (error && error.code !== '23505') throw error;
    },

    async recordFeedback(feedback: ClientFeedback): Promise<void> {
      // Mapped field by field, so nothing the caller adds to the object can
      // reach the insert. The table's CHECK refuses any value outside
      // CLIENT_FEEDBACK as well.
      const row =
        feedback.kind === 'section'
          ? {
              kind: 'section',
              topic: feedback.section,
              rating: feedback.rating,
              reasons: [...feedback.reasons],
              brief_id: feedback.briefId,
            }
          : feedback.kind === 'brief'
            ? {
                kind: 'brief',
                topic: 'brief',
                rating: feedback.rating,
                reasons: [...feedback.sections],
                brief_id: feedback.briefId,
              }
            : { kind: feedback.kind, topic: feedback.topic };

      const { error } = await adapter.client.from('client_feedback').insert({
        client_user_id: adapter.principal.userId,
        account_id: adapter.principal.accountId,
        ...row,
      });

      if (error) throw error;
    },
  };
}
