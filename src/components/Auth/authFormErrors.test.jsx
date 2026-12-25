import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { initI18n } = await import('../../i18n');
const { useAuthStore } = await import('../../zustand/useAuthStore');
const { default: LoginForm } = await import('./Login/LoginForm');
const { default: RegisterForm } = await import('./Register/RegisterForm');

const login = vi.fn();
const show = (form) => render(<MemoryRouter>{form}</MemoryRouter>);
const submit = (container) => fireEvent.submit(container.querySelector('form'));
const invalid = (container) => [...container.querySelectorAll('[aria-invalid="true"]')];
const description = (field) =>
  field
    .getAttribute('aria-describedby')
    .split(' ')
    .map((id) => document.getElementById(id).textContent)
    .join(' ');

beforeAll(() => initI18n('en'));
beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ login });
});

describe('several errors at once', () => {
  it('sign in: each field has its own text, all are announced, the first one gets focus', () => {
    const { container } = show(<LoginForm />);
    expect(invalid(container)).toHaveLength(0);
    submit(container);

    const [email, password] = [screen.getByLabelText('Enter email'), screen.getByLabelText('Enter password')];
    expect(invalid(container)).toEqual([email, password]);
    expect(description(email)).toBe('Enter your email');
    expect(description(password)).toBe('Enter your password');
    expect(document.activeElement).toBe(email);
    const alert = screen.getAllByRole('alert').map((el) => el.textContent).join(' ');
    expect(alert).toContain('Enter your email');
    expect(alert).toContain('Enter your password');
    expect(login).not.toHaveBeenCalled();
  });

  it('sign in: with a correct email focus goes to the password', () => {
    const { container } = show(<LoginForm />);
    fireEvent.change(screen.getByLabelText('Enter email'), { target: { name: 'email', value: 'a@b.co' } });
    submit(container);
    expect(invalid(container)).toEqual([screen.getByLabelText('Enter password')]);
    expect(document.activeElement).toBe(screen.getByLabelText('Enter password'));
  });

  it('sign up: every invalid field points to a text that exists', () => {
    const { container } = show(<RegisterForm />);
    submit(container);
    const fields = invalid(container);
    expect(fields.length).toBeGreaterThanOrEqual(4);
    fields.forEach((field) => expect(description(field)).toMatch(/\S/));
    expect(document.activeElement).toBe(fields[0]);
  });
});
