import { describe, expect, it } from 'vitest';
import { getUserHobbies, getUserInterests } from './profileInfoHelpers';

describe('profileInfoHelpers interests/hobbies', () => {
  it('returns interest keys from array storage', () => {
    expect(getUserInterests({ interests: ['tech', 'music'] })).toEqual(['tech', 'music']);
  });

  it('parses comma-separated interests', () => {
    expect(getUserInterests({ interests: 'tech, music' })).toEqual(['tech', 'music']);
  });

  it('returns hobby keys from array storage', () => {
    expect(getUserHobbies({ hobbies: ['reading', 'gaming'] })).toEqual(['reading', 'gaming']);
  });

  it('parses comma-separated hobbies', () => {
    expect(getUserHobbies({ hobbies: 'reading,gaming' })).toEqual(['reading', 'gaming']);
  });
});