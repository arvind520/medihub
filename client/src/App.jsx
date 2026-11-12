/**
 * FILE: client/src/App.jsx
 * PURPOSE: Sets up React Router.
 *          Includes a `ProtectedRoute` component that forces
 *          the user to sign in before viewing certain pages.
 */
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./contexts/useAuth";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import RoleSelect from "./pages/RoleSelect";
import BrandMark from "./components/BrandMark";

// A wrapper for routes that require login
function ProtectedRoute({ children }) {
  const { isSignedIn, isLoaded, user } = useAuth();
  const location = useLocation();

  if (!isLoaded)
    return (
    <div className="loading-screen" role="status">
      <BrandMark />
      <p>Getting your care space ready</p>
    </div>
  );

  if (!isSignedIn) return <Navigate to="/login" replace />;
  if (user?.onboardingComplete === false && location.pathname !== "/select-role") {
    return <Navigate to="/select-role" replace />;
  }

  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/select-role"
          element={
            <ProtectedRoute>
              <RoleSelect />
            </ProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
