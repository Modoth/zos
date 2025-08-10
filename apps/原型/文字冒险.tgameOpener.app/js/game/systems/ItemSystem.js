import { GameSystem } from './GameSystem.js';
import { Item } from '../items/Item.js';
import { ItemAgent } from '../agents/ItemAgent.js';
import { t } from '../../i18n/i18n.js';

export class ItemSystem extends GameSystem {
  constructor(engine) {
    super(engine);
  }

  init() {
    // System is initialized. Can spawn items in the world here if needed.
  }

  createAgent(character) {
    const agent = new ItemAgent(character);
    const storyItems = this.engine.storyData.items || {};
    const initialState = this.engine.storyData.initialState[character.id] || {};
    const itemIds = initialState.items || [];
    
    itemIds.forEach(itemId => {
        const itemData = storyItems[itemId];
        if (itemData) {
            agent.backpack.push(new Item(
                itemId,
                t(itemId, itemData.name),
                itemData.isUsable,
                itemData.equipmentSlot || null,
                itemData.stats || {}
            ));
        }
    });
    
    return agent;
  }

  // This system itself has no state to save, as items are on agents.
  serialize() {
    return {};
  }

  deserialize(data, context) {
    // No system-level state to load.
  }
}
