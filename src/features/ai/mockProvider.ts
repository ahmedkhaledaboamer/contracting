import type { AiProvider } from './types';
import { aiRepository } from './repository';

/**
 * AI provider used by the screens. `askAssistant` goes through the read-only API (`POST /ai/assistant/ask`); in
 * development the mock API answers it with the rule-based engine in `engine.ts`, and a backend or LLM service can
 * take its place without changing the screens. The role is taken from the session on the server, never from
 * `context.role`. Risk predictions come from `GET /ai/predictions` (`predictions.ts`). Call summaries are still
 * computed here.
 */
export const mockAiProvider: AiProvider = {
  async askAssistant(question, context) {
    return aiRepository.askAssistant({ question, locale: context.locale ?? 'en', projectId: context.projectId });
  },

  async summarizeCall(transcript) {
    const warranty = /warranty|guarantee|\u0636\u0645\u0627\u0646/i.test(transcript);
    const urgent =
      /offline|not working|stopped|\u0645\u062a\u0648\u0642\u0641|\u0644\u0627 \u064a\u0639\u0645\u0644/i.test(
        transcript
      );
    const project = /prj-2026-001/i.test(transcript) ? 'prj-1' : undefined;
    return {
      summary: warranty
        ? 'Customer reports a device failure and asks for a warranty inspection.'
        : 'Customer reports a service issue that requires technician follow-up.',
      suggestedPriority: urgent ? 'urgent' : 'medium',
      suggestedCategory: warranty ? 'warranty' : 'maintenance',
      linkedProjectId: project
    };
  },

  /** Computed by the read-only predictions endpoint from the records; filtered by the caller's role on the server. */
  async predictRisks() {
    return aiRepository.predictions();
  }
};
