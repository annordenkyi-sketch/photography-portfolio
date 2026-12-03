// =========================================================================
// Demo data for the admin — bookings, payments and notifications, built
// together around TODAY so the dashboard, calendar, payments and
// notifications always look current and agree with each other.
//
// Every record is defined by an offset in days from today (day(0) = today,
// day(-8) = eight days ago). Shoots never fall on a Sunday (the studio's
// day off): a Sunday moves to the Monday after (future) or the Saturday
// before (past). Slots are chosen so no two active bookings overlap, even
// after that move.
//
// The services rebuild these sample records once a day (see
// services/demoSeeds.js); records the admin creates are kept.
// Packages, prices and slot counts come from src/data/packages.js.
// =========================================================================
import { packages, formatCedis } from '../data/packages.js'

const pkg = (id) => packages.find((p) => p.id === id)

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

// 'YYYY-MM-DD' in local time.
export function localIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const TODAY = startOfToday()
// The day these records were built for (services compare against it).
export const DEMO_DAY = localIso(TODAY)

function addDays(n) {
  const d = new Date(TODAY)
  d.setDate(d.getDate() + n)
  return d
}

// Shoot date `n` days from today, moved off Sunday.
function shootDay(n) {
  const d = addDays(n)
  if (d.getDay() === 0) d.setDate(d.getDate() + (n < 0 ? -1 : 1))
  return d
}

// Timestamp `n` days from today at hh:mm local time.
function stamp(n, hh, mm = 0) {
  const d = addDays(n)
  d.setHours(hh, mm, 0, 0)
  return d.toISOString()
}

const shortDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

const SLOT_START = { slot_1: '08:00', slot_2: '10:00', slot_3: '13:00', slot_4: '15:00' }
const ALL_DAY = ['slot_1', 'slot_2', 'slot_3', 'slot_4']

// --- Bookings -----------------------------------------------------------
// [id, client, phone, packageId, shootDayOffset, slotIds, location, status,
//  createdDayOffset, notes, extra]
const BOOKING_ROWS = [
  // Today
  ['bk_001', 'Kwame Asante', '+233 24 123 4567', 'event', 0, ['slot_3', 'slot_4'], 'Labadi Beach Hotel, Accra', 'confirmed', -12, 'Company end-of-year party. Candid shots plus a group photo at 16:00.'],
  ['bk_002', 'Abena Mensah', '+233 20 987 6543', 'portrait', 0, ['slot_2'], 'Studio, East Legon', 'confirmed', -6, 'Graduation portraits with her parents. Bring the kente stole.'],
  // This week
  ['bk_004', 'Yaw Nkrumah', '+233 55 210 3344', 'portrait', 2, ['slot_1'], 'Legon Botanical Garden, Accra', 'confirmed', -3, 'Outdoor portraits for a new CV and LinkedIn profile.'],
  ['bk_003', 'Ama Owusu', '+233 26 444 7788', 'wedding-standard', 4, ALL_DAY, 'Mövenpick Ambassador Hotel, Accra', 'confirmed', -40, 'Church ceremony at 10:00, reception from 14:00. Second shooter requested.'],
  ['bk_016', 'Dede Quaye', '+233 27 909 1212', 'portrait', 5, ['slot_1'], 'Osu, Accra', 'rejected', -4, 'Family portrait in the morning.', { rejectionReason: 'Already fully booked that morning. Offered the following Tuesday instead.' }],
  // Coming up (requests and confirmed shoots)
  ['bk_005', 'Efua Darko', '+233 50 333 6677', 'event', 6, ['slot_3', 'slot_4'], 'Kempinski Hotel, Accra', 'pending', 0, '60th birthday dinner. Would like a few posed family photos first.'],
  ['bk_006', 'Kofi Boateng', '+233 24 678 9012', 'portrait', 9, ['slot_2'], 'Studio, East Legon', 'pending', -1, 'Couple portraits for their engagement announcement.'],
  ['bk_009', 'Kwabena Appiah', '+233 20 111 2233', 'event', 11, ['slot_1', 'slot_2'], 'Accra International Conference Centre', 'confirmed', -9, 'Product launch. Stage shots and guest arrivals.'],
  ['bk_010', 'Adjoa Sarpong', '+233 54 222 8899', 'portrait', 13, ['slot_3'], 'Studio, East Legon', 'confirmed', -5, 'Maternity portraits, golden hour if possible.'],
  ['bk_008', 'Akosua Frimpong', '+233 26 555 1010', 'wedding-standard', 17, ALL_DAY, 'Peduase Valley Resort, Aburi', 'confirmed', -30, 'Traditional engagement in the morning, white wedding in the afternoon.'],
  ['bk_007', 'Nana Yaa Attah', '+233 20 333 4455', 'wedding-premium', 24, ALL_DAY, 'Labadi Beach Hotel, Accra', 'pending', -2, 'Beach wedding, about 200 guests. Asking about the printed album.'],
  // Past
  ['bk_011', 'Esi Agyeman', '+233 24 707 3030', 'portrait', -3, ['slot_2'], 'Studio, East Legon', 'completed', -20, 'Corporate headshots for the team page.'],
  ['bk_012', 'Kojo Antwi', '+233 55 808 4040', 'event', -8, ['slot_3', 'slot_4'], 'Mövenpick Ambassador Hotel, Accra', 'completed', -35, 'Charity gala. Gallery delivered.'],
  ['bk_015', 'Mawuli Agbeko', '+233 20 606 7070', 'event', -12, ['slot_1', 'slot_2'], 'Tema Community 25', 'cancelled', -30, 'Naming ceremony. Client cancelled two weeks before.'],
  ['bk_013', 'Afia & Kweku Mensah', '+233 27 121 5656', 'wedding-standard', -15, ALL_DAY, 'Royal Senchi Resort, Akosombo', 'completed', -70, 'Riverside ceremony. Album ordered.'],
  ['bk_014', 'Selasi Tetteh', '+233 50 434 9898', 'portrait', -25, ['slot_1'], 'Independence Square, Accra', 'completed', -30, 'Graduation portraits.'],
]

const bookingDate = {}
export const demoBookings = BOOKING_ROWS.map(([id, clientName, phone, packageId, day, slotIds, location, status, created, notes, extra]) => {
  const p = pkg(packageId)
  const date = shootDay(day)
  bookingDate[id] = date
  return {
    id,
    clientName,
    phone,
    email: `${clientName.split(/[ &]+/)[0].toLowerCase()}.${clientName.split(' ').pop().toLowerCase()}@example.com`,
    package: p.name,
    totalAmount: p.amount,
    date: localIso(date),
    time: SLOT_START[slotIds[0]],
    slotIds,
    location,
    notes,
    status,
    createdAt: stamp(created, 9 + (Math.abs(created) % 8), 15),
    ...extra,
  }
})

const bookingById = Object.fromEntries(demoBookings.map((b) => [b.id, b]))

// --- Payments -----------------------------------------------------------
// [id, bookingId, amount, method, dayOffset, hh, status, note, extra]
const PAYMENT_ROWS = [
  ['pay_008', 'bk_010', 800, 'cash', 0, 9, 'paid', 'Paid in full at the studio.'],
  ['pay_004', 'bk_003', 3000, 'momo', -1, 11, 'paid', 'Balance, via MTN MoMo.'],
  ['pay_005', 'bk_004', 400, 'momo', -3, 10, 'deposit_paid', '50% deposit.'],
  ['pay_010', 'bk_011', 400, 'cash', -3, 16, 'paid', 'Balance, paid after the shoot.'],
  ['pay_002', 'bk_002', 800, 'card', -6, 14, 'paid', 'Paid in full online.'],
  ['pay_007', 'bk_009', 1500, 'momo', -8, 12, 'deposit_paid', '50% deposit.'],
  ['pay_012', 'bk_012', 1500, 'momo', -8, 18, 'paid', 'Balance, on the night.'],
  ['pay_001', 'bk_001', 1500, 'momo', -11, 10, 'deposit_paid', '50% deposit via MTN MoMo.'],
  ['pay_014', 'bk_013', 3000, 'card', -16, 15, 'paid', 'Balance, before the wedding.'],
  ['pay_009', 'bk_011', 400, 'momo', -20, 9, 'deposit_paid', '50% deposit.'],
  ['pay_015', 'bk_014', 800, 'momo', -28, 11, 'paid', 'Paid in full.'],
  ['pay_006', 'bk_008', 3000, 'bank', -28, 13, 'deposit_paid', '50% deposit, bank transfer.'],
  ['pay_016', 'bk_015', 1500, 'momo', -29, 10, 'refunded', '50% deposit.', { refundReason: 'Client cancelled two weeks before the event.', refundedAt: stamp(-14, 11) }],
  ['pay_011', 'bk_012', 1500, 'bank', -33, 10, 'deposit_paid', '50% deposit, bank transfer.'],
  ['pay_003', 'bk_003', 3000, 'bank', -38, 12, 'deposit_paid', '50% deposit, bank transfer.'],
  ['pay_013', 'bk_013', 3000, 'bank', -68, 10, 'deposit_paid', '50% deposit, bank transfer.'],
]

export const demoPayments = PAYMENT_ROWS.map(([id, bookingId, amount, method, day, hh, status, note, extra]) => ({
  id,
  bookingId,
  amount,
  method,
  date: stamp(day, hh, 5),
  status,
  note,
  ...extra,
}))

// --- Notifications --------------------------------------------------------
const METHOD = { momo: 'MoMo', card: 'card', cash: 'cash', bank: 'bank transfer' }
const pay = (id) => demoPayments.find((p) => p.id === id)
const booked = (bkId) => {
  const b = bookingById[bkId]
  return `${b.clientName} booked ${b.package} for ${shortDate(bookingDate[bkId])}`
}
const paid = (payId) => {
  const p = pay(payId)
  const b = bookingById[p.bookingId]
  const what = p.status === 'deposit_paid' ? `a ${formatCedis(p.amount)} deposit` : formatCedis(p.amount)
  return `${b.clientName} paid ${what} by ${METHOD[p.method]}`
}

// [id, type, message, targetType, targetId, dayOffset, hh, mm, read]
const NOTIFICATION_ROWS = [
  ['notif_001', 'new_booking', booked('bk_005'), 'booking', 'bk_005', 0, 8, 20, false],
  ['notif_002', 'payment_received', paid('pay_008'), 'payment', 'pay_008', 0, 9, 5, false],
  ['notif_003', 'new_booking', booked('bk_006'), 'booking', 'bk_006', -1, 17, 40, false],
  ['notif_004', 'payment_received', paid('pay_004'), 'payment', 'pay_004', -1, 11, 5, true],
  ['notif_005', 'new_booking', booked('bk_007'), 'booking', 'bk_007', -2, 14, 30, true],
  ['notif_006', 'new_booking', booked('bk_004'), 'booking', 'bk_004', -3, 9, 50, true],
  ['notif_007', 'payment_received', paid('pay_005'), 'payment', 'pay_005', -3, 10, 5, true],
  ['notif_008', 'new_booking', booked('bk_016'), 'booking', 'bk_016', -4, 13, 10, true],
  ['notif_009', 'payment_received', paid('pay_007'), 'payment', 'pay_007', -8, 12, 5, true],
  ['notif_010', 'booking_cancelled', `${bookingById.bk_015.clientName}'s ${bookingById.bk_015.package} on ${shortDate(bookingDate.bk_015)} was cancelled`, 'booking', 'bk_015', -14, 11, 0, true],
]

export const demoNotifications = NOTIFICATION_ROWS.map(([id, type, message, targetType, targetId, day, hh, mm, read]) => ({
  id,
  type,
  message,
  targetType,
  targetId,
  createdAt: stamp(day, hh, mm),
  readAt: read ? stamp(day, Math.min(hh + 1, 23), mm) : null,
}))
