import { describe, expect, it } from 'vitest';
import { buildDrilldownHref } from './drilldown';

describe('drill-down links', () => {
  it('preserves existing query values and appends encoded filters', () => {
    expect(buildDrilldownHref('/projects?view=table', { health: 'delayed', owner: 'emp 4', empty: undefined })).toBe(
      '/projects?view=table&health=delayed&owner=emp+4'
    );
  });
});
