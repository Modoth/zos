import { GameSystem } from './GameSystem.js';
import { GeoAgent } from '../agents/GeoAgent.js';
import { Location } from '../locations/Location.js';
import { t } from '../../i18n/i18n.js';

export class GeoSystem extends GameSystem {
  constructor(engine) {
    super(engine);
    this.world = [];
    this.locationMap = new Map();
  }

  init() {
    this.generateWorld();
  }

  generateWorld() {
    const storyWorld = this.engine.libraryData.world;
    this.locationMap.clear();

    // Create all locations first
    storyWorld.locations.forEach(locData => {
        const loc = new Location(locData.id, locData.name, t(`${locData.id}_desc`, locData.description), locData.type);
        this.world.push(loc);
        this.locationMap.set(loc.id, loc);
    });

    // Then create connections
    storyWorld.connections.forEach(connData => {
        const loc1 = this.locationMap.get(connData[0]);
        const loc2 = this.locationMap.get(connData[1]);
        if (loc1 && loc2) {
            loc1.addNeighbor(loc2);
            loc2.addNeighbor(loc1);
        }
    });
  }

  findPath(startLocId, endLocId) {
      if (!this.locationMap.has(startLocId) || !this.locationMap.has(endLocId)) {
          return null;
      }

      const queue = [[this.locationMap.get(startLocId), [this.locationMap.get(startLocId)]]];
      const visited = new Set([startLocId]);

      while (queue.length > 0) {
          const [currentLoc, path] = queue.shift();

          if (currentLoc.id === endLocId) {
              return path;
          }

          const neighbors = currentLoc.neighbors || [];
          for (const neighbor of neighbors) {
              if (!visited.has(neighbor.id)) {
                  visited.add(neighbor.id);
                  const newPath = [...path, neighbor];
                  queue.push([neighbor, newPath]);
              }
          }
      }

      return null; // No path found
  }

  createAgent(character) {
    const characterData = this.engine.libraryData.characters.find(c => c.id === character.id) || {};
    const locationId = characterData.locationId || (this.world.length > 0 ? this.world[0].id : null);
    let startingLocation = locationId ? this.locationMap.get(locationId) : null;
    
    // Fallback if a specific location is not found in the map (e.g. bad library data) but world is not empty
    if (!startingLocation && this.world.length > 0) {
        startingLocation = this.world[0];
    }

    // If there are no locations in the world, we can't create a geo agent.
    if (!startingLocation) {
        return null;
    }

    const agent = new GeoAgent(character, startingLocation);
    return { key: 'geo', agent };
  }

  getAvailableAgentSubtypes() {
    return [
        { id: 'geo', name: t('geoSystem', 'Geography') }
    ];
  }

  serialize() {
      return {
          world: this.world.map(loc => loc.serialize())
      };
  }

  deserialize(data, context) {
      if (!data || !data.world) {
          this.generateWorld(); // Generate from libraryData if not in save
          return;
      }

      this.locationMap.clear();
      this.world = data.world.map(locData => Location.deserialize(locData));
      this.world.forEach(loc => this.locationMap.set(loc.id, loc));
      
      // Re-link neighbors
      this.world.forEach(loc => {
          const locData = data.world.find(ld => ld.id === loc.id);
          if (locData && locData.neighborIds) {
            loc.neighbors = locData.neighborIds.map(neighborId => this.locationMap.get(neighborId)).filter(Boolean);
          }
      });
  }
}
