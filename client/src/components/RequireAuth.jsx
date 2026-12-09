import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from './Loading.jsx';

export default function RequireAuth({ children }) {
  const { member, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading label="Checking your session…" />;
  if (!member) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return children;
}
