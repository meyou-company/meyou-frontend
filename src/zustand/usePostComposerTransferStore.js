import { create } from "zustand";
import { useAuthStore } from "./useAuthStore";

/**
 * A text on its way to the post editor of the own profile. Only set after the user has asked for it; the editor takes it
 * once. It never publishes, and an editor that is not empty asks before it changes anything.
 */
export const usePostComposerTransferStore = create((set, get) => ({
  offer: null,
  offerText(text) {
    const userId = useAuthStore.getState().user?.id;
    if (userId && text) set({ offer: { userId, text } });
  },
  /** The text for this user, or null; afterwards it is gone. */
  take(userId) {
    const { offer } = get();
    set({ offer: null });
    return offer && offer.userId === userId ? offer.text : null;
  },
}));

useAuthStore.subscribe((state, prev) => {
  if (prev.user?.id !== state.user?.id) usePostComposerTransferStore.setState({ offer: null });
});
