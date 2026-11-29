// Guards learner pages: visitors without a session go to /register, then come back here after signing up or in.
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getToken } from '../lib/session';

export default function RequireAuth() {
  const location = useLocation();
  if (!getToken()) {
    return <Navigate to="/register" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}
