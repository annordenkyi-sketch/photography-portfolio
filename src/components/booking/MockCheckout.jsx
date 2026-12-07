import { useEffect, useRef, useState } from 'react'
import * as paymentsService from '../../services/paymentsService.js'
import {
  MOMO_NETWORKS, TEST_CARD_SUCCESS, TEST_CARD_DECLINED, TEST_MOMO_TIMEOUT,
  validateCard, validateMomo, normaliseGhanaPhone,
} from '../../services/mockGateway.js'
import { formatCedis } from '../../data/packages.js'

// Step 3: a Paystack/Hubtel-style checkout — DEMO ONLY, nothing is charged.
// The payment itself goes through paymentsService.initiateDeposit(), the one
// place to swap for the real provider later.
//
// Card details live only in this component's state while the visitor types
// and are cleared as soon as an attempt finishes (success or failure). They
// are never stored or logged.

const EMPTY_CARD = { number: '', expiry: '', cvv: '', name: '' }

// "4084084084084081" → "4084 0840 8408 4081"
const groupCard = (v) => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ')
// "1230" → "12/30"
const formatExpiry = (v) => {
  const d = v.replace(/\D/g, '').slice(0, 4)
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
}

const FAIL_TEXT = {
  declined: 'Your card was declined. No money was taken.',
  timeout: 'No response from your phone — the approval request timed out. No money was taken.',
  invalid: 'Some payment details are missing or incorrect.',
}

export default function MockCheckout({ booking, amount, onProcessingChange, onPaid, onPayLater, onBack }) {
  const [tab, setTab] = useState('momo')
  const [momo, setMomo] = useState({ network: '', phone: booking.phone || '' })
  const [card, setCard] = useState(EMPTY_CARD)
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle') // idle | processing | failed
  const [reason, setReason] = useState('')
  const busyRef = useRef(false)
  const panelRef = useRef(null)
  const errorRef = useRef(null)
  const tabRefs = { momo: useRef(null), card: useRef(null) }

  useEffect(() => { panelRef.current?.focus() }, [])
  useEffect(() => { if (status === 'failed') errorRef.current?.focus() }, [status])

  function switchTab(next) {
    if (status === 'processing') return
    setTab(next)
    setErrors({})
    tabRefs[next].current?.focus()
  }

  function onTabKey(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      switchTab(tab === 'momo' ? 'card' : 'momo')
    }
  }

  function onNetworkKey(e) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const i = Math.max(0, MOMO_NETWORKS.findIndex((n) => n.id === momo.network))
    const next = MOMO_NETWORKS[(i + step + MOMO_NETWORKS.length) % MOMO_NETWORKS.length].id
    setMomo((m) => ({ ...m, network: next }))
    e.currentTarget.querySelector(`[data-network="${next}"]`)?.focus()
  }

  async function handlePay(e) {
    e.preventDefault()
    if (busyRef.current) return // a double click pays once
    const method = tab === 'momo'
      ? { type: 'momo', network: momo.network, phone: momo.phone }
      : { type: 'card', ...card }
    const problems = tab === 'momo' ? validateMomo(momo) : validateCard(card)
    setErrors(problems)
    if (Object.keys(problems).length) return

    busyRef.current = true
    setStatus('processing')
    onProcessingChange(true)
    const result = await paymentsService.initiateDeposit(booking, method)
    setCard(EMPTY_CARD) // card details are gone as soon as the attempt ends
    busyRef.current = false
    onProcessingChange(false)
    if (result.ok) {
      onPaid(result.payment)
      return
    }
    setReason(result.reason)
    setStatus('failed')
  }

  function tryAgain() {
    setStatus('idle')
    setReason('')
    setErrors({})
  }

  if (status === 'processing') {
    const phone = normaliseGhanaPhone(momo.phone) || momo.phone
    return (
      <div className="bk2-body bkx-checkout">
        <div className="bkx-processing" role="status" aria-live="polite">
          <span className="bkx-spinner" aria-hidden="true" />
          {tab === 'momo' ? (
            <>
              <p className="bkx-processing-title">Approve the prompt on your phone</p>
              <p className="bkx-processing-text">
                We sent a {formatCedis(amount)} request to {phone}. Enter your MoMo PIN to approve it.
              </p>
            </>
          ) : (
            <>
              <p className="bkx-processing-title">Processing payment…</p>
              <p className="bkx-processing-text">Please don&rsquo;t close this window.</p>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <form id="bkx-pay-form" className="bk2-body bkx-checkout" onSubmit={handlePay} noValidate ref={panelRef} tabIndex={-1} aria-labelledby="bkx-pay-title">
        <div className="bkx-pay-head">
          <h3 id="bkx-pay-title" className="bkx-step-title">Pay {formatCedis(amount)} deposit</h3>
          <span className="bkx-demo-badge">Demo mode: no real money is charged</span>
        </div>

        {status === 'failed' && (
          <div className="bkx-error" role="alert" tabIndex={-1} ref={errorRef}>
            <p className="bkx-error-title">Payment failed</p>
            <p>{FAIL_TEXT[reason] || FAIL_TEXT.invalid}</p>
            <div className="bkx-error-actions">
              <button type="button" className="bk2-confirm bk-press" onClick={tryAgain}>Try again</button>
              <button type="button" className="bkx-secondary bk-press" onClick={onPayLater}>Pay later</button>
            </div>
          </div>
        )}

        {status !== 'failed' && (
          <>
            <div className="bkx-tabs" role="tablist" aria-label="Payment method" onKeyDown={onTabKey}>
              {[['momo', 'Mobile Money'], ['card', 'Card']].map(([id, label]) => (
                <button
                  key={id}
                  ref={tabRefs[id]}
                  type="button"
                  role="tab"
                  id={`bkx-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls={`bkx-panel-${id}`}
                  tabIndex={tab === id ? 0 : -1}
                  className={`bkx-tab${tab === id ? ' is-on' : ''}`}
                  onClick={() => switchTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'momo' ? (
              <div id="bkx-panel-momo" role="tabpanel" aria-labelledby="bkx-tab-momo" className="bkx-panel">
                <p className="bkx-field-label" id="bkx-network-label">Network</p>
                <div className="bkx-chips" role="radiogroup" aria-labelledby="bkx-network-label" onKeyDown={onNetworkKey}>
                  {MOMO_NETWORKS.map((n, i) => {
                    const on = momo.network === n.id
                    return (
                      <button
                        key={n.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={on || (!momo.network && i === 0) ? 0 : -1}
                        data-network={n.id}
                        className={`bkx-chip${on ? ' is-on' : ''}`}
                        onClick={() => { setMomo((m) => ({ ...m, network: n.id })); setErrors((x) => ({ ...x, network: undefined })) }}
                      >
                        {n.label}
                      </button>
                    )
                  })}
                </div>
                {errors.network && <p className="bk2-error" role="alert">{errors.network}</p>}

                <label className="bkx-field-label" htmlFor="bkx-momo-phone">MoMo number</label>
                <input
                  id="bkx-momo-phone"
                  className="bkx-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={momo.phone}
                  onChange={(e) => setMomo((m) => ({ ...m, phone: e.target.value }))}
                  placeholder="+233 24 123 4567"
                  aria-invalid={errors.phone ? true : undefined}
                  aria-describedby="bkx-momo-hint"
                />
                {errors.phone && <p className="bk2-error" role="alert">{errors.phone}</p>}
                <p id="bkx-momo-hint" className="bkx-hint">
                  Demo: any Ghana number approves · <b>{TEST_MOMO_TIMEOUT}</b> times out.
                </p>
              </div>
            ) : (
              <div id="bkx-panel-card" role="tabpanel" aria-labelledby="bkx-tab-card" className="bkx-panel">
                <label className="bkx-field-label" htmlFor="bkx-card-number">Card number</label>
                <input
                  id="bkx-card-number"
                  className="bkx-input"
                  inputMode="numeric"
                  autoComplete="cc-number"
                  value={card.number}
                  onChange={(e) => setCard((c) => ({ ...c, number: groupCard(e.target.value) }))}
                  placeholder="1234 5678 9012 3456"
                  aria-invalid={errors.number ? true : undefined}
                  aria-describedby="bkx-card-hint"
                />
                {errors.number && <p className="bk2-error" role="alert">{errors.number}</p>}
                <div className="bkx-row">
                  <div>
                    <label className="bkx-field-label" htmlFor="bkx-card-expiry">Expiry</label>
                    <input
                      id="bkx-card-expiry"
                      className="bkx-input"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      value={card.expiry}
                      onChange={(e) => setCard((c) => ({ ...c, expiry: formatExpiry(e.target.value) }))}
                      placeholder="MM/YY"
                      aria-invalid={errors.expiry ? true : undefined}
                    />
                    {errors.expiry && <p className="bk2-error" role="alert">{errors.expiry}</p>}
                  </div>
                  <div>
                    <label className="bkx-field-label" htmlFor="bkx-card-cvv">CVV</label>
                    <input
                      id="bkx-card-cvv"
                      className="bkx-input"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={3}
                      value={card.cvv}
                      onChange={(e) => setCard((c) => ({ ...c, cvv: e.target.value.replace(/\D/g, '').slice(0, 3) }))}
                      placeholder="123"
                      aria-invalid={errors.cvv ? true : undefined}
                    />
                    {errors.cvv && <p className="bk2-error" role="alert">{errors.cvv}</p>}
                  </div>
                </div>
                <label className="bkx-field-label" htmlFor="bkx-card-name">Name on card</label>
                <input
                  id="bkx-card-name"
                  className="bkx-input"
                  autoComplete="cc-name"
                  value={card.name}
                  onChange={(e) => setCard((c) => ({ ...c, name: e.target.value }))}
                  aria-invalid={errors.name ? true : undefined}
                />
                {errors.name && <p className="bk2-error" role="alert">{errors.name}</p>}
                <p id="bkx-card-hint" className="bkx-hint">
                  Demo test cards: <b>{TEST_CARD_SUCCESS}</b> succeeds · <b>{TEST_CARD_DECLINED}</b> is declined.
                  Any future expiry and any 3-digit CVV.
                </p>
              </div>
            )}
          </>
        )}
      </form>
      {status !== 'failed' && (
        <footer className="bk2-foot bkx-foot">
          <button type="button" className="bkx-text-btn" onClick={onBack}>Back</button>
          <button type="submit" form="bkx-pay-form" className="bk2-confirm bk-press">Pay {formatCedis(amount)}</button>
        </footer>
      )}
    </>
  )
}
