// Contact form submission service.
// Sends the Contact page's message through Netlify Forms (see
// netlifyForms.js), which emails it to the studio. Nothing is stored in
// the visitor's browser: if sending fails, the visitor is told so and can
// try again.
import { submitNetlifyForm, readableDate } from './netlifyForms.js'

// Client-side validation.
// Email is optional when a phone number is given (phone-first clients);
// a message needs at least one way to reply.
function validate({ name, email, message, phone = '' }) {
  const errors = {}
  if (!name || !name.trim()) errors.name = 'Please enter your name.'
  const hasEmail = Boolean(email && email.trim())
  if (hasEmail && !/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Please enter a valid email address.'
  if (!hasEmail && !(phone && phone.trim())) errors.email = 'Please give an email or a phone number so I can reply.'
  if (!message || !message.trim()) errors.message = 'Please write a short message.'
  return errors
}

// Sends a message. Resolves to:
//   { ok: true }                                  — Netlify accepted it
//   { ok: false, errors: { <field>: string } }    — invalid fields
//   { ok: false, errors: { form: string } }       — couldn't be sent
// `phone` is optional here (the Contact page requires and checks it).
// `shootType`, `preferredDate` ('YYYY-MM-DD') and `location` are optional
// extras from the Contact page; they're sent only when filled in.
export async function sendMessage({ name, email, message, phone = '', shootType = '', preferredDate = '', location = '' }) {
  const clientErrors = validate({ name, email, message, phone })
  if (Object.keys(clientErrors).length) return { ok: false, errors: clientErrors }

  const result = await submitNetlifyForm('contact', {
    name,
    phone,
    email,
    shootType,
    preferredDate: readableDate(preferredDate),
    location,
    message,
  })
  if (result.ok) return { ok: true }
  return { ok: false, errors: { form: 'Your message couldn’t be sent just now. Please try again in a moment.' } }
}
