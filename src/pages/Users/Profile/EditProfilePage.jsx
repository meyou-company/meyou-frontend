import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLocation, useNavigate } from 'react-router-dom';

import EditProfileForm from '../../../components/Users/Profile/EditProfileForm/EditProfileForm';
import { profileApi } from '../../../services/profileApi';
import { useAuthStore } from '../../../zustand/useAuthStore';

export default function EditProfilePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  /** Opened from the search to fill in the data a filter needs: return to that search (previous entry). */
  const { fromSearch = false, section } = useLocation().state ?? {};

  const handleSave = async (payload) => {
    try {
      await profileApi.updateProfile(payload);

      toast.success(t('profile.editForm.toast.profileUpdated'));
      await useAuthStore.getState().refreshMe();
      if (fromSearch) navigate(-1);
    } catch (error) {
      console.error(t('profile.editForm.errors.updateError:'), error);
    }
  };

  return (
    <EditProfileForm
      onSave={handleSave}
      onBack={() => (fromSearch ? navigate(-1) : navigate('/profile'))}
      initialSection={section}
    />
  );
}
