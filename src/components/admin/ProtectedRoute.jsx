import { Navigate, useLocation } from 'react-router-dom'
import { isAuthenticated } from '../../services/authService.js'

// Wraps the admin layout. Redirects to the login page when the admin is
// not authenticated, passing the page they were trying to open (with its
// query string) so the login can send them back there.
export default function ProtectedRoute({ children }) {
  const location = useLocation()
  if (!isAuthenticated()) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}
