import { GameSystem } from './GameSystem.js';
import { BusinessAgent } from '../agents/BusinessAgent.js';

export class BusinessSystem extends GameSystem {
  constructor(engine) {
    super(engine);
    this.itemPrices = new Map();
  }

  init() {
    const prices = this.engine.storyData.prices || {};
    for (const [itemId, price] of Object.entries(prices)) {
        this.itemPrices.set(itemId, price);
    }
  }

  createAgent(character) {
    const initialState = this.engine.storyData.initialState[character.id] || {};
    const startingDeposit = initialState.hasOwnProperty('deposit') ? initialState.deposit : 50; // Default
    return new BusinessAgent(character, startingDeposit);
  }

  getPrice(item) {
    return this.itemPrices.get(item.id) || 10;
  }

  serialize() {
    return {};
  }

  deserialize(data) {
    // Prices are re-initialized in init()
  }
}
