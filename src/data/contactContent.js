// Copy for the /contact page. Placeholders are in [BRACKETS] and listed in
// PLACEHOLDERS below. The email fills itself in from Admin → Settings
// (studio profile) once a real one is saved; until then the page shows the
// bracketed placeholder text.

export const contactContent = {
  hero: {
    title: 'Let’s capture your story',
    cta: 'Get in touch',
  },
  info: {
    eyebrow: 'Get in touch',
    title: 'Tell me about your day',
    lead: 'Weddings, portraits, graduations and events across Ghana. Send a message or call, and I’ll reply within 48 hours with availability.',
    direct: 'Reach me directly',
    labels: {
      phone: 'Phone',
      email: 'Email',
      studio: 'Studio',
    },
    packageLink: 'Book a package instead',
  },
  form: {
    title: 'Send a message',
    sub: 'Share a few details and I’ll get back to you with availability.',
    send: 'Send request',
    sending: 'Sending…',
    sentTitle: 'Message sent — thank you.',
    sentBody: 'I’ll get back to you within 48 hours',
    sendAnother: 'Send another message',
    error: 'I couldn’t send that just now. Please check the fields and try again.',
  },
}

// Shown until the studio profile has a real value (Admin → Settings).
export const PLACEHOLDERS = {
  email: '[Studio email]',
}
