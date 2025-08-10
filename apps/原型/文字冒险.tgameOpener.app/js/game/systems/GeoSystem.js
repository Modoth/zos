import { GameSystem } from './GameSystem.js';
import { GeoAgent } from '../agents/GeoAgent.js';
import { Location } from '../locations/Location.js';
import { t } from '../../i18n/i18n.js';

export class GeoSystem extends GameSystem {
  constructor(engine) {
    super(engine);
    this.world = [];
  }

  init() {
    this.generateWorld();
  }

  generateWorld() {
    const storyWorld = this.engine.storyData.world;
    const locationMap = new Map();
    // Create all locations first
    storyWorld.locations.forEach(locData => {
        const loc = new Location(locData.id, t(locData.id, locData.name), t(`${locData.id}_desc`, locData.description), locData.type);
        this.world.push(loc);
        locationMap.set(loc.id, loc);
    });
    // Then create connections
    storyWorld.connections.forEach(connData => {
        const parent = locationMap.get(connData.parent);
        const child = locationMap.get(connData.child);
        if (parent && child) {
            parent.addChild(child);
        }
    });
  }

  createAgent(character) {
    const initialState = this.engine.storyData.initialState[character.id] || {};
    const locationId = initialState.locationId || this.engine.storyData.world.locations[0].id; // Default
    let startingLocation = this.world.find(loc => loc.id === locationId);
    
    // Fallback if a specific location wasn't found
    if (!startingLocation) {
        startingLocation = this.world[0];
    }

    return new GeoAgent(character, startingLocation);
  }

  serialize() {
      return {
          world: this.world.map(loc => loc.serialize())
      };
  }

  deserialize(data, context) {
      if (!data.world) {
          this.generateWorld(); // Generate from storyData if not in save
          return;
      }
      this.world = data.world.map(locData => Location.deserialize(locData));
      // Re-link parents and children
      this.world.forEach(loc => {
          const locData = data.world.find(ld => ld.id === loc.id);
          if (locData.parentId) {
              loc.parent = this.world.find(p => p.id === locData.parentId);
          }
          loc.children = locData.childrenIds.map(childId => this.world.find(c => c.id === childId));
      });
  }
}
