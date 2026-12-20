import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import FriendsContent from "../../components/Friends/FriendsContent";
import { useAuthStore } from "../../zustand/useAuthStore";

export default function FriendsPage() {
  const navigate = useNavigate();
  const userId = useAuthStore((s) => s.user?.id);
  const openProfile = useCallback(
    (username) => username && navigate(`/profile/${username}`),
    [navigate],
  );

  return (
    <FriendsContent
      // Another account starts from scratch: no lists, counters, query or pending answers of the previous one.
      key={userId ?? "guest"}
      onBack={() => navigate(-1)}
      onOpenProfile={openProfile}
      onFindFriends={() => navigate("/search")}
    />
  );
}
