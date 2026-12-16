// Whether the Portfolio wall is moving right now (being dragged, or gliding
// after a throw). The photo row pauses its drift meanwhile, so the two never
// compete for frames on a slow phone.
let moving = false
const listeners = new Set()

export function setWallMoving(value) {
  if (value === moving) return
  moving = value
  listeners.forEach((fn) => fn(value))
}

export const isWallMoving = () => moving

export function onWallMoving(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
