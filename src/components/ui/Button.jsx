import { useContext } from 'react'
import { Link } from 'react-router-dom'
import { ButtonArea } from './buttonArea.js'
import './Button.css'

// The one button for the whole product (public site, booking pop-up,
// admin). A real <button>, a router <Link> (`to`) or an <a> (`href`).
//
// Arrow reveal: at rest the label shows; on hover / keyboard focus the
// label slides a little and a line arrow slides in from the edge (→, or ←
// with `back`). Room for the arrow is always reserved, so nothing moves
// around it. Touch screens show the arrow at rest and shrink slightly on
// press. Reduced motion: the arrow appears instantly. `loading` swaps the
// arrow for a spinner and ignores clicks; disabled buttons don't reveal.
// The accessible name is the label only (the arrow is aria-hidden).
// Timing and the arrow distance: Button.css (--ui-btn-ms, --ui-btn-shift).
//
// Look: each area keeps its own design. The area comes from <ButtonArea>
// (public by default; the admin and the booking pop-up set theirs), and
// `variant` picks that area's style:
//   variant: 'primary' | 'secondary' (outline) | 'ghost' | 'link'
//   size:    'sm' | 'md' | 'lg'
//   tone:    'danger' (admin: red)
//   skin:    a specific existing style instead of the area's (e.g. the
//            Packages card button 'pk-book', the footer pill 'sf-book').
// The area context lives in buttonArea.js.

const LOOKS = {
  public: { primary: 'xoon-btn', secondary: 'xoon-btn xoon-btn--ghost', ghost: 'xoon-btn xoon-btn--ghost', link: 'xoon-text-link' },
  admin: { primary: 'btn btn-primary', secondary: 'btn btn-secondary', ghost: 'btn btn-secondary', link: 'ui-btn-adminlink', danger: 'btn btn-danger' },
  booking: { primary: 'bk2-confirm bk-press', secondary: 'bkx-secondary bk-press', ghost: 'bkx-text-btn', link: 'bkx-text-btn' },
}

export default function Button({
  variant = 'primary',
  size = 'md',
  tone,
  skin,
  back = false,
  arrow = true,
  loading = false,
  disabled,
  to,
  href,
  type,
  className = '',
  children,
  onClick,
  ...rest
}) {
  const area = useContext(ButtonArea)
  const looks = LOOKS[area] || LOOKS.public
  const look = skin ?? (tone === 'danger' && looks.danger ? looks.danger : looks[variant] || looks.primary)
  const cls = [
    'ui-btn',
    `ui-btn--${variant}`,
    size !== 'md' && `ui-btn--${size}`,
    back && 'ui-btn--back',
    loading && 'is-loading',
    look,
    className,
  ].filter(Boolean).join(' ')

  const icon = loading
    ? <span className="ui-btn__icon ui-btn__icon--spin" aria-hidden="true"><span className="ui-btn__spinner" /></span>
    : arrow
      ? <span className="ui-btn__icon" aria-hidden="true">{back ? '←' : '→'}</span>
      : null
  const inner = (
    <>
      {back && icon}
      <span className="ui-btn__label">{children}</span>
      {!back && icon}
    </>
  )
  // While loading, clicks (and form submits through this button) do nothing.
  const handleClick = (e) => {
    if (loading) { e.preventDefault(); return }
    onClick?.(e)
  }

  if (to != null) {
    return <Link to={to} className={cls} onClick={handleClick} aria-busy={loading || undefined} {...rest}>{inner}</Link>
  }
  if (href != null) {
    return <a href={href} className={cls} onClick={handleClick} aria-busy={loading || undefined} {...rest}>{inner}</a>
  }
  return (
    <button
      type={type || 'button'}
      className={cls}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={handleClick}
      {...rest}
    >
      {inner}
    </button>
  )
}
