import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { initI18n } = await import('../../../i18n');
const { useAuthStore } = await import('../../../zustand/useAuthStore');
const { default: RegisterForm } = await import('./RegisterForm');

const register = vi.fn();
const onSuccess = vi.fn();
const AGE = 'I am 18 years of age or older';

function open() {
  const { container } = render(
    <MemoryRouter>
      <RegisterForm onSuccess={onSuccess} />
    </MemoryRouter>,
  );
  const set = (name, value) =>
    fireEvent.change(container.querySelector(`[name="${name}"]`), { target: { name, value } });
  set('firstName', 'Anna');
  set('email', 'anna@example.com');
  set('password', 'Secret123');
  set('confirmPassword', 'Secret123');
  return {
    submit: () => fireEvent.submit(container.querySelector('form')),
    policy: container.querySelector('[name="acceptPolicy"]'),
    age: screen.getByLabelText(AGE),
  };
}

beforeAll(() => initI18n('en'));
beforeEach(() => {
  vi.clearAllMocks();
  register.mockResolvedValue({ ok: true });
  useAuthStore.setState({ register });
});

describe('RegisterForm: 18+ confirmation', () => {
  it('starts unchecked and blocks the form with its own message', () => {
    const { submit, policy, age } = open();
    expect(age.checked).toBe(false);
    fireEvent.click(policy);
    submit();
    expect(register).not.toHaveBeenCalled();
    expect(age.getAttribute('aria-invalid')).toBe('true');
    expect(policy.getAttribute('aria-invalid')).toBeNull();
    expect(document.getElementById(age.getAttribute('aria-describedby')).textContent).toBe(
      'Confirm that you are at least 18 years old',
    );
  });

  it('names both checkboxes when neither is ticked', () => {
    const { submit } = open();
    submit();
    const text = document.getElementById('register-submit-error').textContent;
    expect(text).toContain('You must accept the terms and privacy policy');
    expect(text).toContain('Confirm that you are at least 18 years old');
  });

  it('sends ageConfirmed: true', async () => {
    const { submit, policy, age } = open();
    fireEvent.click(policy);
    fireEvent.click(age);
    submit();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('anna@example.com'));
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ acceptedTerms: true, ageConfirmed: true }),
    );
  });

  it('shows the refusal of the server in the language of the page', async () => {
    register.mockResolvedValue({
      ok: false,
      error: { response: { status: 400, data: { code: 'AGE_CONFIRMATION_REQUIRED', message: 'raw' } } },
    });
    const { submit, policy, age } = open();
    fireEvent.click(policy);
    fireEvent.click(age);
    submit();
    await waitFor(() => expect(document.getElementById('register-submit-error')).toBeTruthy());
    const text = document.getElementById('register-submit-error').textContent;
    expect(text).toMatch(/18/);
    expect(text).not.toContain('raw');
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
