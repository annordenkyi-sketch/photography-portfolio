import { createContext } from 'react'

// Which area's button look <Button /> uses: 'public' (default), 'admin'
// or 'booking'. AdminApp and the booking pop-up provide theirs.
export const ButtonArea = createContext('public')
