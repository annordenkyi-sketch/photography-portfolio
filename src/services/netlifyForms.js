// Sends a form to Netlify Forms — the site's host records each submission
// and emails it to the studio (set up under Forms in the Netlify dashboard).
//
// The forms and their fields are declared in public/netlify-forms.html;
// every field sent here must be listed there too, or Netlify drops it.
// Submissions go to that file's path because Netlify only records
// submissions sent to a static page with no redirect ("/" redirects).
//
// Returns { ok: true } once Netlify has accepted the submission, or
// { ok: false } if it couldn't be sent (offline, Netlify error) — nothing
// is stored in the visitor's browser either way.
//
// Local development (`npm run dev`) has no Netlify, so the submission is
// only logged to the console and treated as sent, to keep the forms
// testable. Only the deployed site actually sends.
const FORMS_PAGE = '/netlify-forms.html'

export async function submitNetlifyForm(formName, fields) {
  const body = new URLSearchParams({ 'form-name': formName, 'bot-field': '' })
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      body.append(key, String(value).trim())
    }
  }

  if (import.meta.env.DEV) {
    console.info(`[netlifyForms] (dev only, not sent) "${formName}"`, Object.fromEntries(body))
    await new Promise((resolve) => setTimeout(resolve, 500))
    return { ok: true }
  }

  try {
    const res = await fetch(FORMS_PAGE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    return { ok: res.ok }
  } catch {
    return { ok: false }
  }
}

// "2026-12-12" → "Saturday 12 December 2026 (2026-12-12)", for the email.
export function readableDate(iso) {
  if (!iso) return ''
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  const long = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return `${long} (${iso})`
}
