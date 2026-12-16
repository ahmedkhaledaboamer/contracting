import { describe, expect, it } from 'vitest';
import { teamByRole } from '../data/team';
import { noTeams } from './useLookups';

describe('noTeams', () => {
  it('has every technical role, so screens can read any of them while teams load or fail', () => {
    expect(Object.keys(noTeams.teamByRole).sort()).toEqual(Object.keys(teamByRole).sort());
    Object.values(noTeams.teamByRole).forEach((ids) => expect(ids).toEqual([]));
  });
});
