import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));

import MfaCodeField from './MfaCodeField';

function Harness({ mode = 'totp', variant = 'auto', initial = '', onValue }) {
  const [value, setValue] = useState(initial);
  return (
    <MfaCodeField
      label="Code"
      mode={mode}
      variant={variant}
      value={value}
      onChange={(v) => {
        setValue(v);
        onValue?.(v);
      }}
    />
  );
}

const cell = (n) => screen.getByLabelText(`${n} / 6`);
const code = () => [1, 2, 3, 4, 5, 6].map((n) => cell(n).value).join('');
const paste = (el, text) => fireEvent.paste(el, { clipboardData: { getData: () => text } });

describe('MfaCodeField — six cells', () => {
  it('typing digit by digit moves to the next cell', () => {
    render(<Harness />);
    cell(1).focus();
    '123456'.split('').forEach((d, i) => {
      fireEvent.change(cell(i + 1), { target: { value: d } });
    });
    expect(code()).toBe('123456');
    expect(document.activeElement).toBe(cell(6));
  });

  it('several digits landing in one cell at once (fast typing / autofill) fill the following cells', () => {
    render(<Harness />);
    fireEvent.change(cell(1), { target: { value: '123456' } });
    expect(code()).toBe('123456');
    expect(document.activeElement).toBe(cell(6));
  });

  it('a digit typed next to the existing one replaces it instead of being dropped', () => {
    render(<Harness initial="1" />);
    fireEvent.change(cell(1), { target: { value: '17' } });
    expect(cell(1).value).toBe('7');
    expect(document.activeElement).toBe(cell(2));
  });

  it('pasting a whole code (with spaces) into any cell fills all six', () => {
    render(<Harness />);
    paste(cell(4), '123 456');
    expect(code()).toBe('123456');
  });

  it('pasting part of a code into a middle cell fills from that cell', () => {
    render(<Harness initial="12" />);
    paste(cell(3), '34');
    expect(code()).toBe('1234');
    expect(document.activeElement).toBe(cell(5));
  });

  it('non-digits are ignored', () => {
    render(<Harness />);
    fireEvent.change(cell(1), { target: { value: 'a' } });
    paste(cell(1), 'abc');
    expect(code()).toBe('');
  });

  it('Backspace clears the cell, then on an empty cell steps back and clears the previous one', () => {
    render(<Harness initial="123" />);
    fireEvent.keyDown(cell(3), { key: 'Backspace' });
    expect(code()).toBe('12');
    fireEvent.keyDown(cell(3), { key: 'Backspace' });
    expect(code()).toBe('1');
    expect(document.activeElement).toBe(cell(2));
  });

  it('arrow keys move between cells', () => {
    render(<Harness initial="12" />);
    cell(2).focus();
    fireEvent.keyDown(cell(2), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(cell(1));
    fireEvent.keyDown(cell(1), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(cell(2));
  });

  it('one-time-code autofill: first cell advertises it and the hidden field fills the code', () => {
    const { container } = render(<Harness />);
    expect(cell(1).getAttribute('autocomplete')).toBe('one-time-code');
    expect(cell(2).getAttribute('autocomplete')).toBe('off');
    fireEvent.change(container.querySelector('.mfa-otp-cells__autofill'), { target: { value: '654321' } });
    expect(code()).toBe('654321');
  });
});

describe('MfaCodeField — backup code', () => {
  it('single field keeps letters and the dash, max 12 characters', () => {
    const onValue = vi.fn();
    render(<Harness mode="backup" variant="single" onValue={onValue} />);
    const input = screen.getByLabelText('Code');
    expect(input.getAttribute('maxlength')).toBe('12');
    fireEvent.change(input, { target: { value: 'abcd-efgh' } });
    expect(onValue).toHaveBeenLastCalledWith('abcd-efgh');
    expect(screen.queryByLabelText('1 / 6')).toBeNull();
  });
});
