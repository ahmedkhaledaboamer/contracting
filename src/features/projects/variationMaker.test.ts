import { describe, expect, it } from 'vitest';
import { projects } from '../../data/projects';
import { createVariation, reviewVariation, updateVariation } from '../operations/engine';

const GM = 'emp-2';
const CEO = 'emp-1';

describe('B2: nobody approves a variation they raised or revised', () => {
  it('refuses the maker and anyone who revised it, at every step', () => {
    const project = projects[1];
    const input = { projectId: project.id, description: 'Client change', costImpact: 500, timeImpactDays: 0 };
    const variation = createVariation(input, GM);
    expect(variation.by).toBe(GM);
    expect(() => reviewVariation(project.id, variation.id, 'gm', true, GM)).toThrow('projects.variation.own');
    updateVariation(project.id, variation.id, { ...input, description: 'Client change, revised' }, CEO);
    expect(variation.makers).toContain(CEO);
    expect(() => reviewVariation(project.id, variation.id, 'gm', true, CEO)).toThrow('projects.variation.own');
  });
});
