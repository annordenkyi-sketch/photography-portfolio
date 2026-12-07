// One figure on the Dashboard / Payments summary row.
export default function StatCard({ label, value, tone, note }) {
  return (
    <article className={`stat-card stat-card--${tone}`}>
      <p className="stat-card-label">{label}</p>
      <p className="stat-card-value">{value}</p>
      {note && <p className="stat-card-note">{note}</p>}
    </article>
  )
}
