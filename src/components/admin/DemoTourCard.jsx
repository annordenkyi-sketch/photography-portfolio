import { Link } from 'react-router-dom'
import * as demoTour from '../../services/demoTour.js'
import { useDemoData } from '../../services/demoStorage.js'
import Button from '../ui/Button.jsx'

// "Try the demo" checklist on the Dashboard: a few things a visitor can do
// on their own, each ticking itself off when done. Hidden with "Hide"
// (Settings → Demo data brings it back).
const ITEMS = {
  accept: { label: 'Accept a booking request', to: '/admin/bookings?status=pending' },
  payment: { label: 'Record a payment', to: '/admin/bookings?status=confirmed' },
  block: { label: 'Block a day or a slot', to: '/admin/calendar' },
  upload: { label: 'Upload a photo', to: '/admin/portfolio' },
  theme: { label: 'Try dark mode', hint: 'Use the moon button in the top bar' },
}

export default function DemoTourCard() {
  const tour = useDemoData(() => demoTour.getTour())
  if (tour.hidden) return null

  const doneCount = demoTour.STEPS.filter((s) => tour.done[s]).length
  const allDone = doneCount === demoTour.STEPS.length

  return (
    <section className="demo-tour" aria-label="Try the demo">
      <header className="demo-tour-head">
        <div>
          <h2>Try the demo</h2>
          <p className="demo-tour-progress">
            {allDone ? 'All done — that’s the tour.' : `${doneCount} of ${demoTour.STEPS.length} done`}
          </p>
        </div>
        <Button skin="demo-tour-hide" variant="link" onClick={() => demoTour.setHidden(true)}>
          Hide
        </Button>
      </header>
      <ul className="demo-tour-list">
        {demoTour.STEPS.map((step) => {
          const item = ITEMS[step]
          const done = tour.done[step]
          return (
            <li key={step} className={`demo-tour-item${done ? ' is-done' : ''}`}>
              <span className="demo-tour-check" aria-hidden="true">
                {done && (
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3.5 8.5l3 3 6-7" />
                  </svg>
                )}
              </span>
              {item.to ? (
                <Link to={item.to} className="demo-tour-link">{item.label}</Link>
              ) : (
                <span className="demo-tour-text">
                  {item.label}
                  <span className="demo-tour-hint"> · {item.hint}</span>
                </span>
              )}
              <span className="sr-only">{done ? ' (done)' : ' (to do)'}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
