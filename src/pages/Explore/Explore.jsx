import { useNavigate } from "react-router-dom";
import ExploreContent from "../../components/Explore/ExploreContent";
import { useAuthStore } from "../../zustand/useAuthStore";

export default function Explore() {
  const navigate = useNavigate();
  const userId = useAuthStore((s) => s.user?.id);

  return (
    <ExploreContent
      // Another account starts from scratch: no results, filters or pending answers of the previous one.
      key={userId ?? "guest"}
      onBack={() => navigate(-1)}
      onOpenProfile={(username) => username && navigate(`/profile/${username}`)}
    />
  );
}
