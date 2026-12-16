import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { hasCustomCredentials, isAuthenticated, login } from '../../services/authService.js'
import { DEMO_ADMIN } from '../../data/adminAccount.js'
import * as studioProfile from '../../services/studioProfileService.js'
import { LOGIN_IMAGE } from '../../data/adminImagery.js'
import Button from '../../components/ui/Button.jsx'

// Where to go after logging in: the admin page the visitor was trying to
// open (passed by ProtectedRoute), otherwise the Dashboard.
function destination(state) {
  const from = state?.from
  return typeof from === 'string' && from.startsWith('/admin/') && !from.startsWith('/admin/login')
    ? from
    : '/admin/dashboard'
}

export default function AdminLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // The demo details are shown until someone changes the login in Settings
  // (then they'd be wrong).
  const [showDemoHint] = useState(() => !hasCustomCredentials())
  const profile = studioProfile.getProfile()

  // Already logged in: skip the form.
  if (isAuthenticated()) return <Navigate to={destination(location.state)} replace />

  function fillDemoLogin() {
    setEmail(DEMO_ADMIN.email)
    setPassword(DEMO_ADMIN.password)
    setError('')
  }

  function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const ok = login(email, password)
    if (ok) {
      navigate(destination(location.state), { replace: true })
      return
    }
    setError('Invalid email or password')
  }

  return (
    <main className="admin-shell admin-login-page">
      <section className="admin-login-media">
        <div className="photo-slideshow" aria-hidden="true">
          <img
            src={LOGIN_IMAGE.src}
            alt=""
            width="1920"
            height="1080"
            fetchPriority="high"
            className="photo-slide is-active"
          />
        </div>
        <div className="admin-login-media-scrim" aria-hidden="true" />
        <div className="admin-login-media-copy">
          <p className="admin-login-media-eyebrow">{profile.name}</p>
          <h2 className="admin-login-media-tagline">
            Where every frame holds a story worth keeping.
          </h2>
        </div>
      </section>

      <section className="admin-login-form-wrap">
        <div className="admin-card admin-login-card">
          <header className="admin-login-card-header">
            <span className="admin-login-monogram" aria-hidden="true">
              {(profile.name || 'P').charAt(0).toUpperCase()}
            </span>
            <h1 className="admin-login-title">Admin login</h1>
            <p className="admin-login-subtitle">Welcome back to your studio.</p>
          </header>

          <form className="admin-form" onSubmit={handleSubmit} noValidate={false}>
            <div className="form-field">
              <label htmlFor="admin-email">Email</label>
              <input
                type="email"
                id="admin-email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                autoFocus
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="admin-password">Password</label>
              <div className="admin-password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="admin-password"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="admin-password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-controls="admin-password"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {error && (
              <p className="form-error admin-login-error" role="alert">
                {error}
              </p>
            )}

            <Button className="admin-submit" type="submit">
              Log in
            </Button>
          </form>

          {showDemoHint && (
            <div className="admin-login-demo">
              <p>
                <span className="admin-login-demo-label">Demo login</span>
                {' '}{DEMO_ADMIN.email} · {DEMO_ADMIN.password}
              </p>
              <Button skin="admin-login-demo-fill" variant="link" onClick={fillDemoLogin}>
                Fill in demo login
              </Button>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
