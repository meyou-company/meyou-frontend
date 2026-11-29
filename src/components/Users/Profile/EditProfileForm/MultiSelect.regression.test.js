import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const multiSelectPath = resolve(
  'src/components/Users/Profile/EditProfileForm/MultiSelect.jsx',
);

describe('MultiSelect interests/hobbies regression', () => {
  it('imports react-select components before rendering default MultiValue', () => {
    const source = readFileSync(multiSelectPath, 'utf8');
    expect(source).toMatch(/import Select, \{ components \} from 'react-select'/);
    expect(source).toContain('<components.MultiValue {...props} />');
  });
});