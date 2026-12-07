import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from './Loading.jsx';

export default function RequireAuth({ children }) {
  const { member, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="center-loading" style={{ height: '100vh' }}>
        <div className="spinner" />
      </div>
    );
  }
  if (!member) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return children;
}
