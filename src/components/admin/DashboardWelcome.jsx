import { useEffect, useMemo, useState } from 'react'
import * as bookingsService from '../../services/bookingsService.js'
import * as studioProfile from '../../services/studioProfileService.js'
import { useDemoData } from '../../services/demoStorage.js'
import { DASHBOARD_WELCOME_IMAGE } from '../../data/adminImagery.js'
import { toIsoDate } from './MonthCalendar.jsx'

function greeting(hour) {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function DashboardWelcome() {
  const now = useMemo(() => new Date(), [])
  const todayIso = toIsoDate(now) // local date, not UTC
  // Stays current when a booking changes (e.g. accepted in the window below).
  const todayShoots = useDemoData(
    () =>
      bookingsService.getAll().filter(
        (b) => b.date === todayIso && (b.status === 'confirmed' || b.status === 'completed'),
      ).length,
  )
  // The studio name from Settings, kept in sync when it's edited.
  const [name, setName] = useState(() => studioProfile.getProfile().name)
  useEffect(() => {
    const refresh = () => setName(studioProfile.getProfile().name)
    window.addEventListener(studioProfile.CHANGED_EVENT_NAME, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(studioProfile.CHANGED_EVENT_NAME, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const dateStr = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const g = greeting(now.getHours())

  return (
    <section className="dashboard-welcome" aria-label="Welcome banner">
      <img
        className="dashboard-welcome-bg"
        src={DASHBOARD_WELCOME_IMAGE.src}
        alt=""
        width="1920"
        height="600"
        fetchPriority="high"
        aria-hidden="true"
      />
      <div className="dashboard-welcome-overlay" aria-hidden="true" />
      <div className="dashboard-welcome-content">
        <p className="dashboard-welcome-eyebrow">{g}</p>
        <h1 className="dashboard-welcome-title">{name}</h1>
        <p className="dashboard-welcome-meta">
          <span>{dateStr}</span>
          <span aria-hidden="true" className="dashboard-welcome-dot">·</span>
          <span>
            {todayShoots === 0
              ? 'No shoots today'
              : `${todayShoots} shoot${todayShoots === 1 ? '' : 's'} today`}
          </span>
        </p>
      </div>
    </section>
  )
}
