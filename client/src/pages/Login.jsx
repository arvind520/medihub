import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/useAuth";
import BrandMark from "../components/BrandMark";

export default function Login() {
  const { isSignedIn, signIn, user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const isSignup = mode === "signup";

  if (isSignedIn) {
    return (
      <Navigate
        to={user?.onboardingComplete === false ? "/select-role" : "/dashboard"}
        replace
      />
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch(
        `http://localhost:5000/api/auth/${isSignup ? "signup" : "login"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            ...(isSignup ? { firstName, lastName, phone } : {}),
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not authenticate.");

      signIn(data.token, data.user);
      navigate(data.isNewUser ? "/select-role" : "/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError.message || "Could not authenticate.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="role-page">
      <section className="role-card">
        <Link className="brand-lockup" to="/" aria-label="MediHelp home">
          <BrandMark />
          <span>MediHelp</span>
        </Link>
        <h1>{isSignup ? "Create your account" : "Welcome back"}</h1>
        <p>
          {isSignup
            ? "Create an account with your email and password, then choose how to use MediHelp."
            : "Sign in with your email address and password."}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          {isSignup && (
            <>
              <label className="form-field">
                <span>First name</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  className="form-control"
                />
              </label>
              <label className="form-field">
                <span>Last name (optional)</span>
                <input
                  type="text"
                  maxLength={80}
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  className="form-control"
                />
              </label>
            </>
          )}
          <label className="form-field">
            <span>Email address</span>
            <input
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="form-control"
            />
          </label>
          {isSignup && (
            <label className="form-field">
              <span>Phone number</span>
              <input
                type="tel"
                required
                autoComplete="tel"
                pattern="\+?[1-9][0-9]{7,14}"
                maxLength={16}
                placeholder="+919876543210"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="form-control"
              />
              <small className="text-slate-500">
                Include your country code so patients and helpers can coordinate visits.
              </small>
            </label>
          )}
          <label className="form-field">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete={isSignup ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="form-control"
            />
            {isSignup && (
              <small className="text-slate-500">Use at least 8 characters.</small>
            )}
          </label>
          {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="app-primary-button w-full">
            {loading ? "Please wait..." : isSignup ? "Create account" : "Sign in"}
          </button>
          <p className="text-center text-sm text-slate-600">
            {isSignup ? "Already have an account?" : "New to MediHelp?"}{" "}
            <button
              type="button"
              className="font-semibold text-sky-700"
              onClick={() => {
                setMode(isSignup ? "signin" : "signup");
                setError("");
              }}
            >
              {isSignup ? "Sign in" : "Create account"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
