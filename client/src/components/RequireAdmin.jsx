import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from './Loading.jsx';

export default function RequireAdmin({ children }) {
  const { member, loading } = useAuth();
  if (loading) return <Loading />;
  if (!member) return <Navigate to="/login" replace />;
  if (!member.roles.includes('admin')) return <Navigate to="/" replace />;
  return children;
}
