import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function ProtectedRoute({ children }) {
  const { user, yukleniyor } = useAuth();

  if (yukleniyor) {
    return <p style={{ padding: "2rem" }}>Yukleniyor...</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
