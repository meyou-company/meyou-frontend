import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

const rtlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'rtl.css');
const rtl = fs.readFileSync(rtlPath, 'utf8');

describe('RTL scope (Arabic locale)', () => {
  it('enables rtl for auth, verify, settings, and home language switcher', () => {
    expect(rtl).toMatch(/html\.locale-ar \.auth/);
    expect(rtl).toMatch(/html\.locale-ar \.verify/);
    expect(rtl).toMatch(/html\.locale-ar \.settings-page/);
    expect(rtl).toMatch(/html\.locale-ar \.home/);
  });

  it('keeps feed/profile layout LTR while menus use RTL', () => {
    expect(rtl).toMatch(/html\.locale-ar \.profile-home/);
    expect(rtl).toContain('direction: ltr');
    expect(rtl).toContain('direction: rtl');
  });

  it('mirrors auth field icon padding for RTL forms', () => {
    expect(rtl).toMatch(/html\.locale-ar \.auth \.authField__iconLeft/);
    expect(rtl).toMatch(/html\.locale-ar \.auth \.authField__iconRight/);
  });
});