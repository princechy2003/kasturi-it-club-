import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from './Loading.jsx';

export const OFFICER_ROLES = [
  'president',
  'vice_president',
  'treasurer',
  'secretary',
  'public_relations_head',
  'co_vice_president',
  'co_secretary',
  'co_treasurer',
  'co_public_relations_head',
];

export default function RequireStaff({ children }) {
  const { member, loading } = useAuth();
  if (loading) return <Loading />;
  if (!member) return <Navigate to="/login" replace />;
  const isStaff = member.roles.includes('admin') || member.roles.some((r) => OFFICER_ROLES.includes(r));
  if (!isStaff) return <Navigate to="/" replace />;
  return children;
}
