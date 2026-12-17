import { describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { aiMock } from '../../mocks/aiMock';
import { roles } from '../../lib/permissions';
import type { RoleId } from '../../types/domain';
import { mockAiProvider } from './mockProvider';

/** Calls the mock endpoint as the signed-in user of a role (the role comes from the session). */
const ask = (question: string, role: RoleId) =>
  aiMock.askAssistant({ question, locale: 'en' }, { actorId: roles.find((r) => r.id === role)!.userId });

describe('AI assistant mock endpoint and provider', () => {
  it('returns the deterministic project-delay answer with linked evidence', async () => {
    seedCaseStudy();
    const first = await ask('Why is PRJ-2026-001 delayed?', 'ceo');
    const second = await ask('Why is PRJ-2026-001 delayed?', 'ceo');

    expect(second).toEqual(first);
    expect(first.status).toBe('answered');
    expect(first.sources.map((source) => source.id)).toEqual(
      expect.arrayContaining(['PRJ-2026-001', 'MR-005', 'PO-018'])
    );
    expect(first.confidence).toBeGreaterThan(0.8);
  });

  it('returns a low-confidence answer with no sources for unknown questions', async () => {
    const result = await ask('What will happen in five years?', 'gm');
    expect(result.status).toBe('unknown');
    expect(result.sources).toEqual([]);
    expect(result.facts).toEqual([]);
    expect(result.confidence).toBeLessThan(0.5);
  });

  it('does not expose financial answers to procurement or technical roles', async () => {
    const procurement = await ask('Which payments are overdue?', 'procurementOfficer');
    const technical = await ask('What is the budget of PRJ-2026-001?', 'technicalManager');
    expect(procurement.status).toBe('restricted');
    expect(technical.status).toBe('restricted');
    expect(procurement.sources).toEqual([]);
    expect(technical.facts).toEqual([]);
  });

  it('summarizes calls', async () => {
    const summary = await mockAiProvider.summarizeCall(
      'PRJ-2026-001 water pump stopped working and should be under warranty.'
    );
    expect(summary).toMatchObject({
      suggestedPriority: 'urgent',
      suggestedCategory: 'warranty',
      linkedProjectId: 'prj-1'
    });
  });
});
