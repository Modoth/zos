import { GameSystem } from './GameSystem.js';
import { EquipmentAgent } from '../agents/EquipmentAgent.js';

export class EquipmentSystem extends GameSystem {
  constructor(engine) {
    super(engine);
  }

  init() {
  }

  createAgent(character) {
    const definedSlots = ['weapon', 'armor', 'accessory'];
    return new EquipmentAgent(character, definedSlots);
  }

  serialize() {
    return {};
  }

  deserialize(data) {
  }
}
