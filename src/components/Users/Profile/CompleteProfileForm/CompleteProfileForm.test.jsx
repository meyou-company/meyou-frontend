import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const store = vi.hoisted(() => ({ user: null, refreshMe: vi.fn() }));
const getProfileStatus = vi.hoisted(() => vi.fn());
const updateProfile = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', async (importOriginal) => {
  const t = (key) => key;
  return { ...(await importOriginal()), useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../../../zustand/useAuthStore', () => ({ useAuthStore: (select) => select(store) }));
vi.mock('../../../../services/auth', () => ({ authApi: {} }));
vi.mock('../../../../services/profileApi', () => ({
  profileApi: { getProfileStatus, updateProfile },
}));
vi.mock('../../../../services/locationApi', () => ({
  locationApi: { getCountries: async () => [], getCities: async () => [] },
}));
vi.mock('../../../../services/usersApi', () => ({
  usersApi: {
    checkUsername: async () => ({ available: true }),
    getByUsername: async () => ({ id: 'u1' }),
  },
}));
vi.mock('../../../../components/ThemeToggleDark/ThemeToggleDark', () => ({ default: () => null }));

import CompleteProfileForm from './CompleteProfileForm';
import EditProfileForm from '../EditProfileForm/EditProfileForm';

const FIELD = 'profile.editForm.fields.';
const AGE = 'profile.completeForm.ageConfirm';
const field = (name) => screen.getByLabelText(`${FIELD}${name}`);
const type = (name, value) => fireEvent.change(field(name), { target: { value } });

async function open(Form, user = {}) {
  store.user = { id: 'u1', ageConfirmedAt: user.ageConfirmedAt ?? null };
  getProfileStatus.mockResolvedValue({
    profileCompleted: false,
    user: { id: 'u1', firstName: 'Anna', ...user },
  });
  const onSave = vi.fn().mockResolvedValue(undefined);
  const view = render(<Form onSave={onSave} onBack={() => {}} />, { wrapper: MemoryRouter });
  await waitFor(() => expect(field('firstName').value).toBe('Anna'));
  const submit = () => fireEvent.submit(view.container.querySelector('form'));
  return { ...view, onSave, submit };
}

describe('CompleteProfileForm', () => {
  beforeEach(() => vi.clearAllMocks());

  it('marks only the nickname and the phone as required', async () => {
    const { container } = await open(CompleteProfileForm);
    const starred = [...container.querySelectorAll('.field__star')].map(
      (star) => star.closest('.field').className,
    );
    expect(starred).toEqual(['field field--username', 'field field--phone']);
    for (const name of ['firstName', 'lastName', 'nationality', 'birthDate']) {
      expect(field(name).required).toBe(false);
    }
  });

  it('saves nickname + phone + 18+ with every optional field empty', async () => {
    const { onSave, submit } = await open(CompleteProfileForm);
    type('username', 'anna.k');
    type('phone', '+380501234567');
    fireEvent.click(screen.getByLabelText(AGE));
    submit();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      username: 'anna.k',
      phone: '+380501234567',
      ageConfirmed: true,
    });
    expect(onSave.mock.calls[0][0].birthDate).toBeUndefined();
  });

  it('support, account deletion and logout are possible without finishing it', async () => {
    await open(CompleteProfileForm);
    for (const name of ['menu.support', 'Delete my account', 'menu.logout']) {
      expect(screen.getByRole('button', { name }).disabled).toBe(false);
    }
  });

  it('does not save without the 18+ checkbox', async () => {
    const { onSave, submit, container } = await open(CompleteProfileForm);
    type('username', 'anna.k');
    type('phone', '+380501234567');
    submit();
    expect(container.querySelector('#complete-ageConfirmed-error')).not.toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('a stored confirmation is not asked again and not sent', async () => {
    const { onSave, submit } = await open(CompleteProfileForm, {
      ageConfirmedAt: '2026-12-06T10:15:00.000Z',
    });
    expect(screen.queryByLabelText(AGE)).toBeNull();
    type('username', 'anna.k');
    type('phone', '+380501234567');
    submit();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('ageConfirmed');
  });

  it('an under-18 birth date typed right before Enter (no blur) still blocks the save', async () => {
    const { onSave, submit, container } = await open(CompleteProfileForm);
    type('username', 'anna.k');
    type('phone', '+380501234567');
    fireEvent.click(screen.getByLabelText(AGE));
    type('birthDate', `01.01.${new Date().getFullYear() - 10}`);
    submit();
    expect(container.querySelector('#complete-birthDate-error').textContent).toContain(
      'birthDateUnderAge',
    );
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('EditProfileForm after a minimal onboarding', () => {
  it('the birth date is not required when none is stored', async () => {
    await open(EditProfileForm, { username: 'anna.k', phone: '+380501234567' });
    expect(field('birthDate').required).toBe(false);
  });

  it('a stored birth date still cannot be emptied', async () => {
    await open(EditProfileForm, { birthDate: '1995-05-01T00:00:00.000Z' });
    expect(field('birthDate').required).toBe(true);
  });
});
