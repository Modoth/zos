export const TILE_TYPE = { LAND: 'land', WATER: 'water', FOREST: 'forest' }
export const DIRECTION = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
}
export const DIRECTION_VECTORS = {
  [DIRECTION.N]: { dx: 0, dy: -1 },
  [DIRECTION.NE]: { dx: 1, dy: -1 },
  [DIRECTION.E]: { dx: 1, dy: 0 },
  [DIRECTION.SE]: { dx: 1, dy: 1 },
  [DIRECTION.S]: { dx: 0, dy: 1 },
  [DIRECTION.SW]: { dx: -1, dy: 1 },
  [DIRECTION.W]: { dx: -1, dy: 0 },
  [DIRECTION.NW]: { dx: -1, dy: -1 },
}
