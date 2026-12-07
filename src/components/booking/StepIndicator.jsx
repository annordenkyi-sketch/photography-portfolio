// Progress through the booking pop-up: Details → Deposit → Payment → Done.
const STEPS = [
  { id: 'details', label: 'Details' },
  { id: 'review', label: 'Deposit' },
  { id: 'checkout', label: 'Payment' },
  { id: 'success', label: 'Done' },
]

export default function StepIndicator({ step }) {
  const current = STEPS.findIndex((s) => s.id === step)
  return (
    <ol className="bkx-steps" aria-label="Booking steps">
      {STEPS.map((s, i) => (
        <li
          key={s.id}
          className={`bkx-step-dot${i < current ? ' is-done' : ''}${i === current ? ' is-current' : ''}`}
          aria-current={i === current ? 'step' : undefined}
        >
          <span className="bkx-step-num" aria-hidden="true">{i < current ? '✓' : i + 1}</span>
          <span className="bkx-step-label">{s.label}</span>
        </li>
      ))}
    </ol>
  )
}
