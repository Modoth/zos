import { TILE_TYPE } from './constants.js'

export default class BattlefieldGenerator {
  static generateRandomBattlefield(gridSize) {
    let battlefield = Array(gridSize)
      .fill(null)
      .map(() => Array(gridSize).fill(TILE_TYPE.WATER)) // Start with all water for an island

    // --- 1. Generate Island Landmass using Cellular Automata ---
    const islandSeedPercentage = 0.8 // Percentage of inner grid to initially seed as land
    const landGrowthThreshold = 4 // Water cell becomes land if it has this many land neighbors (out of 8)
    const landErosionThreshold = 3 // Land cell becomes water if it has this few land neighbors (out of 8)
    const islandSmoothingIterations = 7 // More iterations for more rounded shapes

    // Initial seeding: Create a central block of land
    const innerStart = Math.floor(gridSize * ((1 - islandSeedPercentage) / 2))
    const innerEnd = gridSize - 1 - innerStart

    for (let i = innerStart; i < innerEnd; i++) {
      for (let j = innerStart; j < innerEnd; j++) {
        battlefield[i][j] = TILE_TYPE.LAND
      }
    }

    // Apply Cellular Automata rules for island shape
    for (let iter = 0; iter < islandSmoothingIterations; iter++) {
      const newBattlefield = JSON.parse(JSON.stringify(battlefield)) // Deep copy

      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          // Ensure outermost border always remains water
          if (r === 0 || r === gridSize - 1 || c === 0 || c === gridSize - 1) {
            newBattlefield[r][c] = TILE_TYPE.WATER
            continue
          }

          let landNeighbors = 0
          const neighborOffsets = [
            [-1, -1],
            [-1, 0],
            [-1, 1],
            [0, -1],
            [0, 1],
            [1, -1],
            [1, 0],
            [1, 1],
          ]

          for (const [dr, dc] of neighborOffsets) {
            const nr = r + dr
            const nc = c + dc
            if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
              if (battlefield[nr][nc] === TILE_TYPE.LAND) {
                landNeighbors++
              }
            }
          }

          if (battlefield[r][c] === TILE_TYPE.WATER) {
            // Water becomes land if enough land neighbors
            if (landNeighbors >= landGrowthThreshold) {
              newBattlefield[r][c] = TILE_TYPE.LAND
            }
          } else {
            // Current cell is LAND
            // Land becomes water if too few land neighbors (erosion)
            if (landNeighbors <= landErosionThreshold) {
              newBattlefield[r][c] = TILE_TYPE.WATER
            }
          }
        }
      }
      battlefield = newBattlefield
    }

    // --- 2. Generate Rivers from Island Interior Outwards ---
    const numRivers = Math.max(2, Math.floor(gridSize / 7)) // More rivers for larger grids
    const maxRiverLength = gridSize * 3.5 // Increased river length
    const turnChance = 0.3 // Chance for a river to change direction
    const branchChance = 0.05 // Chance for a river to split into a new segment
    const riverWidthChance = 0.6 // Increased chance to make rivers wider
    const minRiverStartDistance = Math.floor(gridSize / 5) // Minimum distance from edge for river start

    let landTiles = []
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        if (battlefield[r][c] === TILE_TYPE.LAND) {
          landTiles.push({ r, c })
        }
      }
    }

    for (let i = 0; i < numRivers; i++) {
      if (landTiles.length === 0) break

      let startR, startC
      let attempts = 0
      const maxAttempts = 50 // Prevent infinite loops if no suitable start found

      // Find a suitable starting point for the river (on land, not too close to the edge)
      do {
        const randomIndex = Math.floor(Math.random() * landTiles.length)
        const { r, c } = landTiles[randomIndex]
        startR = r
        startC = c

        const distToEdge = Math.min(
          startR,
          gridSize - 1 - startR,
          startC,
          gridSize - 1 - startC,
        )
        if (distToEdge > minRiverStartDistance) {
          break
        }
        attempts++
      } while (attempts < maxAttempts)

      if (attempts === maxAttempts) continue // Couldn't find a good start point

      let currentRiverHeads = []
      // Choose an initial direction that generally moves outwards
      let dr = 0,
        dc = 0
      const randDir = Math.floor(Math.random() * 4)
      if (randDir === 0) {
        dr = -1
      } // Up
      else if (randDir === 1) {
        dr = 1
      } // Down
      else if (randDir === 2) {
        dc = -1
      } // Left
      else {
        dc = 1
      } // Right

      currentRiverHeads.push({ r: startR, c: startC, dr: dr, dc: dc, steps: 0 })

      while (currentRiverHeads.length > 0) {
        let nextHeads = []
        for (const head of currentRiverHeads) {
          let { r, c, dr, dc, steps } = head

          if (steps >= maxRiverLength) {
            continue // River segment has reached its max length
          }

          // Mark current cell as water
          if (battlefield[r][c] !== TILE_TYPE.WATER) {
            // Only convert if not already water
            battlefield[r][c] = TILE_TYPE.WATER
          }

          // Potentially make the river wider (up to 3 tiles total width)
          if (Math.random() < riverWidthChance) {
            const sideNeighbors = []
            // Determine perpendicular neighbors based on current flow direction
            if (dr !== 0) {
              // Moving vertically, so width is horizontal
              sideNeighbors.push([r, c - 1], [r, c + 1])
            } else if (dc !== 0) {
              // Moving horizontally, so width is vertical
              sideNeighbors.push([r - 1, c], [r + 1, c])
            }

            let addedWidthTiles = 0
            // Attempt to convert side neighbors to water
            for (const [nr, nc] of sideNeighbors) {
              if (
                nr >= 0 &&
                nr < gridSize &&
                nc >= 0 &&
                nc < gridSize &&
                battlefield[nr][nc] !== TILE_TYPE.WATER
              ) {
                battlefield[nr][nc] = TILE_TYPE.WATER
                addedWidthTiles++
                if (addedWidthTiles >= 2) break // Added max 2 side tiles, making total width up to 3
              }
            }
          }

          // Determine next direction (chance to turn)
          let newDr = dr
          let newDc = dc
          if (Math.random() < turnChance) {
            if (dr !== 0) {
              // Was moving vertically, turn horizontally
              newDc = Math.random() < 0.5 ? 1 : -1
              newDr = 0
            } else {
              // Was moving horizontally, turn vertically
              newDr = Math.random() < 0.5 ? 1 : -1
              newDc = 0
            }
          }

          // Branching
          if (steps > 5 && Math.random() < branchChance) {
            // Only branch after some initial flow
            let branchDr = 0,
              branchDc = 0
            if (newDr !== 0) {
              // Current direction is vertical, branch horizontally
              branchDc = Math.random() < 0.5 ? 1 : -1
            } else {
              // Current direction is horizontal, branch vertically
              branchDr = Math.random() < 0.5 ? 1 : -1
            }
            const branchR = r + branchDr
            const branchC = c + branchDc
            if (
              branchR >= 0 &&
              branchR < gridSize &&
              branchC >= 0 &&
              branchC < gridSize &&
              battlefield[branchR][branchC] !== TILE_TYPE.WATER
            ) {
              nextHeads.push({
                r: branchR,
                c: branchC,
                dr: branchDr,
                dc: branchDc,
                steps: steps + 1,
              })
            }
          }

          // Move to the next cell
          const nextR = r + newDr
          const nextC = c + newDc

          // Validate next move
          if (
            nextR >= 0 &&
            nextR < gridSize &&
            nextC >= 0 &&
            nextC < gridSize
          ) {
            if (
              battlefield[nextR][nextC] === TILE_TYPE.LAND ||
              battlefield[nextR][nextC] === TILE_TYPE.FOREST
            ) {
              // Continue river flow over land or through forest
              nextHeads.push({
                r: nextR,
                c: nextC,
                dr: newDr,
                dc: newDc,
                steps: steps + 1,
              })
            } else if (battlefield[nextR][nextC] === TILE_TYPE.WATER) {
              // Hit existing water (ocean or another river), river merges/stops
              // A small chance to continue into the water to make it look like it's flowing into a larger body
              if (Math.random() < 0.2) {
                // 20% chance to flow one more step into existing water
                nextHeads.push({
                  r: nextR,
                  c: nextC,
                  dr: newDr,
                  dc: newDc,
                  steps: steps + 1,
                })
              }
            }
          } // else: hit grid boundary, river stops
        }
        currentRiverHeads = nextHeads
      }
    }

    // --- 3. Generate Forests using Cellular Automata on remaining land ---
    const initialForestDensity = 0.25 // Initial random forest placement density
    const forestSmoothingIterations = 5 // How many times to apply CA rules for forests
    const forestGrowthThreshold = 5 // Land cell becomes forest if it has this many forest neighbors
    const forestDeathThreshold = 3 // Forest cell becomes land if it has this few forest neighbors

    // Initial seeding of forest tiles (only on existing land, not water)
    for (let i = 1; i < gridSize - 1; i++) {
      for (let j = 1; j < gridSize - 1; j++) {
        if (
          battlefield[i][j] === TILE_TYPE.LAND &&
          Math.random() < initialForestDensity
        ) {
          battlefield[i][j] = TILE_TYPE.FOREST
        }
      }
    }

    // Smoothing iterations for forests
    for (let iter = 0; iter < forestSmoothingIterations; iter++) {
      const newBattlefield = JSON.parse(JSON.stringify(battlefield)) // Deep copy

      for (let r = 1; r < gridSize - 1; r++) {
        for (let c = 1; c < gridSize - 1; c++) {
          if (battlefield[r][c] === TILE_TYPE.WATER) {
            newBattlefield[r][c] = TILE_TYPE.WATER // Water tiles remain water, undisturbed
            continue
          }

          let forestNeighbors = 0
          const neighborOffsets = [
            [-1, -1],
            [-1, 0],
            [-1, 1],
            [0, -1],
            [0, 1],
            [1, -1],
            [1, 0],
            [1, 1],
          ]

          for (const [dr, dc] of neighborOffsets) {
            const nr = r + dr
            const nc = c + dc
            if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
              if (battlefield[nr][nc] === TILE_TYPE.FOREST) {
                forestNeighbors++
              }
            }
          }

          if (battlefield[r][c] === TILE_TYPE.LAND) {
            // A land cell becomes forest if enough neighbors are forest
            if (forestNeighbors >= forestGrowthThreshold) {
              newBattlefield[r][c] = TILE_TYPE.FOREST
            }
          } else if (battlefield[r][c] === TILE_TYPE.FOREST) {
            // A forest cell becomes land if it's too isolated (few forest neighbors)
            if (forestNeighbors < forestDeathThreshold) {
              newBattlefield[r][c] = TILE_TYPE.LAND
            }
          }
        }
      }
      battlefield = newBattlefield
    }

    return battlefield
  }
  static generateRandomFogs(gridSize, battlefield) {
    // 1. Initialize an internal fog grid (e.g., a boolean grid)
    // Initialize to 'false' (no fog)
    let fogGrid = Array(gridSize)
      .fill(null)
      .map(() => Array(gridSize).fill(false))

    // Define CA parameters for fog generation
    const initialFogDensity = 0.15 // Initial random seeding density (lower to allow CA to form clusters)
    const smoothingIterations = 4 // Number of times to apply Cellular Automata rules
    const fogGrowthThreshold = 4 // A non-foggy cell becomes foggy if it has this many foggy neighbors (out of 8)
    const fogDeathThreshold = 2 // A foggy cell becomes non-foggy if it has this few foggy neighbors

    // 2. Seed Fog: Randomly place initial fog spots on non-water tiles
    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        if (
          battlefield[i][j] !== TILE_TYPE.WATER &&
          Math.random() < initialFogDensity
        ) {
          fogGrid[i][j] = true
        }
      }
    }

    // 3. Apply Cellular Automata for Spreading and Clustering
    for (let iter = 0; iter < smoothingIterations; iter++) {
      // Create a new grid for the next state to avoid modifying the current state while iterating
      const newFogGrid = Array(gridSize)
        .fill(null)
        .map(() => Array(gridSize).fill(false))

      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          // Water tiles never have fog, regardless of neighbors
          if (battlefield[r][c] === TILE_TYPE.WATER) {
            newFogGrid[r][c] = false // Ensure water always remains fog-free
            continue
          }

          let foggyNeighbors = 0
          const neighborOffsets = [
            [-1, -1],
            [-1, 0],
            [-1, 1],
            [0, -1],
            [0, 1],
            [1, -1],
            [1, 0],
            [1, 1],
          ]

          for (const [dr, dc] of neighborOffsets) {
            const nr = r + dr
            const nc = c + dc

            // Check bounds and if neighbor is foggy in the *current* iteration's fogGrid
            if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
              if (fogGrid[nr][nc]) {
                foggyNeighbors++
              }
            }
          }

          if (fogGrid[r][c] === false) {
            // Current cell is not foggy
            // A non-foggy cell becomes foggy if it has enough foggy neighbors
            if (foggyNeighbors >= fogGrowthThreshold) {
              newFogGrid[r][c] = true
            } else {
              newFogGrid[r][c] = false
            }
          } else {
            // Current cell is foggy
            // A foggy cell remains foggy if it has enough foggy neighbors, otherwise it dissipates
            if (foggyNeighbors >= fogDeathThreshold) {
              newFogGrid[r][c] = true
            } else {
              newFogGrid[r][c] = false
            }
          }
        }
      }
      fogGrid = newFogGrid // Update the fog grid for the next iteration
    }
    // 4. Convert to Output Format: Array of { x, y } objects
    const fogs = []
    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        // Add fog if the cell is marked as foggy and is not water (redundant check but safe)
        if (fogGrid[i][j] && battlefield[i][j] !== TILE_TYPE.WATER) {
          fogs.push({ x: i, y: j })
        }
      }
    }
    return fogs
  }
}
