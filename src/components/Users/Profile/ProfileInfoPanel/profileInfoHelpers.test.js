import { describe, expect, it } from 'vitest';
import {
  applyPublicAudienceFields,
  getUserHobbies,
  getUserInterests,
} from './profileInfoHelpers';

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

describe('applyPublicAudienceFields hobbies/interests privacy', () => {
  const owner = {
    interests: ['tech'],
    hobbies: ['music'],
    profileVisibility: { interests: true, hobbies: false },
  };

  it('hides hobbies from guest when visibility.hobbies is false', () => {
    const guest = applyPublicAudienceFields(owner);
    expect(guest.interests).toEqual(['tech']);
    expect(guest.hobbies).toEqual([]);
  });

  it('hides interests from guest when visibility.interests is false', () => {
    const guest = applyPublicAudienceFields({
      ...owner,
      profileVisibility: { interests: false, hobbies: true },
    });
    expect(guest.interests).toEqual([]);
    expect(guest.hobbies).toEqual(['music']);
  });
});