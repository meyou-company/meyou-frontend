import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));

import SettingsPasswordInput from './SettingsPasswordInput';

function Form({ onSubmit, open = true }) {
  const [value, setValue] = useState('');
  return (
    <form onSubmit={onSubmit}>
      {open ? (
        <SettingsPasswordInput aria-label="Password" value={value} onChange={(e) => setValue(e.target.value)} />
      ) : null}
    </form>
  );
}

describe('SettingsPasswordInput', () => {
  it('is hidden by default; the eye shows and hides it without clearing or submitting', () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    render(<Form onSubmit={onSubmit} />);
    const input = screen.getByLabelText('Password');
    expect(input.getAttribute('type')).toBe('password');
    fireEvent.change(input, { target: { value: 'pw-1' } });

    const show = screen.getByRole('button', { name: 'auth.common.showPassword' });
    expect(show.getAttribute('type')).toBe('button');
    expect(show.getAttribute('aria-controls')).toBe(input.id);
    fireEvent.click(show);
    expect(input.getAttribute('type')).toBe('text');
    expect(input.value).toBe('pw-1');
    expect(screen.getByRole('button', { name: 'auth.common.hidePassword' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'auth.common.hidePassword' }));
    expect(input.getAttribute('type')).toBe('password');
    expect(input.value).toBe('pw-1');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is hidden again after the field is closed and reopened', () => {
    const view = render(<Form onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'auth.common.showPassword' }));
    view.rerender(<Form onSubmit={vi.fn()} open={false} />);
    view.rerender(<Form onSubmit={vi.fn()} />);
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('password');
  });
});
