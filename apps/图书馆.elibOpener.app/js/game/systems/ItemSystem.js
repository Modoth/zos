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
    const storyItems = this.engine.libraryData.items || {};
    const characterData = this.engine.libraryData.characters.find(c => c.id === character.id) || {};
    const itemIds = characterData.items || [];
    
    itemIds.forEach(itemId => {
        const itemData = storyItems[itemId];
        if (itemData) {
            agent.backpack.push(new Item(
                itemId,
                itemData.name,
                itemData.isUsable,
                itemData.equipmentSlot || null,
                itemData.stats || {},
                itemData.content || '',
                itemData.meta ? { ...itemData.meta } : {} // Deep copy meta to prevent shared object reference
            ));
        }
    });
    
    return { key: 'item', agent };
  }

  getAvailableAgentSubtypes() {
      return [
          { id: 'item', name: t('itemSystem', 'Items') }
      ];
  }

  updateItemDefinitionMeta(itemId, newMeta) {
    if (this.engine.libraryData.items[itemId]) {
        // Merge meta properties to retain existing ones not touched by the update
        this.engine.libraryData.items[itemId].meta = { ...this.engine.libraryData.items[itemId].meta, ...newMeta };
    }
  }

  serialize() {
    return {
      itemDefinitions: this.engine.libraryData.items,
    };
  }

  deserialize(data, context) {
    if (data && data.itemDefinitions) {
        this.engine.libraryData.items = data.itemDefinitions;
    }
  }
}