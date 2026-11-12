import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/useAuth";

export default function AccountMenu() {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = () => {
    signOut();
    navigate("/", { replace: true });
  };

  return (
    <button type="button" className="nav-sign-in" onClick={handleSignOut}>
      Sign out
    </button>
  );
}
