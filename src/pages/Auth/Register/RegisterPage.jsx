import { useNavigate } from "react-router-dom";
import RegisterForm from "../../../components/Auth/Register/RegisterForm";

export default function RegisterPage() {
  const navigate = useNavigate();

  return (
    <RegisterForm
      onBack={() => navigate(-1)}
      onGoLogin={() => navigate("/auth/login")}
      onSuccess={(email) =>
        navigate("/auth/verify-email", {
          replace: true,
          state: { email, verificationCodeSent: true },
        })
      }
    />
  );

}
