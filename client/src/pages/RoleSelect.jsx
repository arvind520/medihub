/**
 * FILE: client/src/pages/RoleSelect.jsx
 * PURPOSE: First-time screen where user chooses Patient or Helper.
 */
import { useState } from "react";
import { useAuth } from "../contexts/useAuth";
import { Link, useNavigate } from "react-router-dom";
import BrandMark from "../components/BrandMark";

export default function RoleSelect() {
  const { getToken, user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const handleSelect = async (role) => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch("http://localhost:5000/api/users/role", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update role");
      }

      updateUser(data.user);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="role-page">
      <div className="role-card">
        <Link className="brand-lockup" to="/" aria-label="MediHelp home">
          <BrandMark />
          <span>MediHelp</span>
        </Link>
        <h1>Welcome, {user?.firstName || "there"}.</h1>
        <p>How would you like to use MediHelp?</p>

        <div className="role-options">
          <button
            onClick={() => handleSelect("patient")}
            disabled={loading}
            className="role-option"
          >
            <span className="role-option-title">I need support</span>
            <span className="role-option-description">
              I’m arranging help for a hospital visit
            </span>
            <span className="role-option-icon" aria-hidden="true">
              +
            </span>
          </button>

          <button
            onClick={() => handleSelect("helper")}
            disabled={loading}
            className="role-option"
          >
            <span className="role-option-title">
              {loading ? "Saving your choice..." : "I want to be a companion"}
            </span>
            <span className="role-option-description">
              I’d like to support people in my community
            </span>
            <span className="role-option-icon" aria-hidden="true">
              ♥
            </span>
          </button>
        </div>
        <Link className="role-back-link" to="/">
          Back to MediHelp
        </Link>
      </div>
    </div>
  );
}
