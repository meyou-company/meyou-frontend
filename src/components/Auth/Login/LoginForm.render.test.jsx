import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => key,
  }),
}));

vi.mock('../../../hooks/useForceDarkTheme', () => ({
  useForceDarkTheme: () => {},
}));

const loginMock = vi.fn();
vi.mock('../../../zustand/useAuthStore', () => ({
  useAuthStore: (selector) =>
    typeof selector === 'function' ? selector({ login: loginMock }) : {},
}));

import LoginForm from './LoginForm';

describe('LoginForm render', () => {
  afterEach(() => cleanup());
  it('shows email and password inputs for a guest', () => {
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>,
    );
    expect(screen.getByPlaceholderText('auth.login.emailPlaceholder')).toBeTruthy();
    expect(screen.getByPlaceholderText('auth.login.passwordPlaceholder')).toBeTruthy();
  });

  it('shows localized invalid-email error without calling login', async () => {
    loginMock.mockClear();

    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>,
    );

    const emailInput = screen.getAllByPlaceholderText('auth.login.emailPlaceholder')[0];
    fireEvent.change(emailInput, { target: { name: 'email', value: 'not-an-email' } });
    fireEvent.blur(emailInput);

    const passwordInput = screen.getAllByPlaceholderText('auth.login.passwordPlaceholder')[0];
    fireEvent.change(passwordInput, { target: { name: 'password', value: 'secret' } });

    expect(screen.getByText('auth.login.errors.emailInvalid')).toBeTruthy();
    expect(loginMock).not.toHaveBeenCalled();
  });
});