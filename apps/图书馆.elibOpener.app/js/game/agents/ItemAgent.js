import { Item } from '../items/Item.js';
import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class ItemAgent extends Agent {
  constructor(character) {
    super(character);
    this.backpack = [];
  }

  // New computed property for overall reading progress
  get progress() {
    let totalProgress = 0;
    let usableItemsWithProgressCount = 0;

    this.backpack.forEach(item => {
      if (item.isUsable && typeof item.meta.progress === 'number') {
        totalProgress += item.meta.progress;
        usableItemsWithProgressCount++;
      }
    });

    return usableItemsWithProgressCount > 0 ? (totalProgress / usableItemsWithProgressCount) : 0;
  }

  getAvailableActions(engine) {
    const canUse = this.backpack.some((i) => i.isUsable);
    const hasItems = this.backpack.length > 0;
    const geoAgent = this.character.getAgent('geo');
    const othersInLocation = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
    const canGive = hasItems && othersInLocation.length > 0;
    const canAsk = othersInLocation.some(c => c.getAgent('item')?.backpack.length > 0);

    return [
      {
        id: 'item.ask',
        text: t('askItemAction', 'Ask for...'),
        system: t('itemSystem', 'Items'),
        timeCost: 1,
        disabled: !canAsk,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            source: async (engine, character) => {
                const geoAgent = character.getAgent('geo');
                return (geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [])
                    .filter(c => c.getAgent('item')?.backpack.length > 0)
                    .map(c => { c.text = c.name; return c; });
            }
          },
          {
            name: 'item',
            type: 'Item',
            source: async (engine, character, resolvedParams) => {
                const targetAgent = resolvedParams.targetCharacter.getAgent('item');
                return targetAgent ? targetAgent.backpack.map(i => { i.text = i.name; return i; }) : [];
            }
          }
        ],
        execute: (engine, character, params) => {
            return params.targetCharacter.type === 'bookshelf' ? 
                this.takeItemFrom(params.item, params.targetCharacter) : 
                this.askForItem(params.item, params.targetCharacter);
        },
      },
      {
        id: 'item.give',
        text: t('giveItemAction', 'Give to...'),
        system: t('itemSystem', 'Items'),
        timeCost: 1, 
        disabled: !canGive,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            source: async (engine, character) => {
              const geoAgent = character.getAgent('geo');
              const others = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
              return others.map(c => { c.text = c.name; return c; });
            },
          },
          {
            name: 'item',
            type: 'Item',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack.map((i) => { i.text = i.name; return i; });
            },
          },
        ],
        execute: (engine, character, params) => {
            return params.targetCharacter.type === 'bookshelf' ?
                this.putItemOn(params.item, params.targetCharacter) :
                this.giveItem(params.item, params.targetCharacter);
        },
      },
      {
        id: 'item.use',
        text: t('useItemAction', 'Use...'),
        system: t('itemSystem', 'Items'),
        timeCost: 0, // No direct time cost here, managed by AsyncController for reading
        disabled: !canUse,
        parameters: [
          {
            name: 'item',
            type: 'Item',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack
                .filter((i) => i.isUsable)
                .map((i) => { 
                    i.text = i.name; 
                    if (typeof i.meta.progress === 'number') {
                        i.text += ` (${i.meta.progress.toFixed(0)}%)`; // Append progress to display name
                    }
                    return i; 
                });
            },
          },
        ],
        execute: (engine, character, params) => {
            return {
                type: 'read',
                book: params.item,
                message: t('usedItem', 'You spend some time reading {0}.', params.item.name)
            };
        },
      },
    ];
  }

  getDisplayProperties() {
    const properties = [];
    const overallProgress = this.progress; // Use the getter

    // Add overall reading progress first
    if (this.backpack.some(item => item.isUsable)) { // Only show overall progress if there's at least one usable item
      properties.push({ 
        key: t('overallReadingProgress', 'Overall Reading Progress'), 
        value: `${overallProgress.toFixed(0)}%` 
      });
    }


    if (this.backpack.length > 0) {
        properties.push({ // This is for the 'Backpack' title itself, not an item
            key: t('backpack', 'Backpack'),
            value: '' // Value can be empty or 'contains items'
        });
      this.backpack.forEach((item) => {
        // Add individual item details with a nested display
        let itemProgressValue = typeof item.meta.progress === 'number' ? `${item.meta.progress.toFixed(0)}%` : t('notStarted', 'Not Started'); // New locale key for 'Not Started'
        properties.push({ key: `  - ${item.name}`, value: itemProgressValue }); // Indent for readability
      });
    } else {
      properties.push({ key: t('backpack', 'Backpack'), value: t('empty', 'Empty') });
    }

    return [
      {C
        systemName: t('itemSystem', 'Items'),
        properties: properties,
      },
    ];
  }

  transferItem(item, fromAgent, toAgent) {
      if (!item || !fromAgent || !toAgent) return false;
      const index = fromAgent.backpack.findIndex((i) => i.id === item.id);
      if (index === -1) return false;
      
      const [transferredItem] = fromAgent.backpack.splice(index, 1);
      toAgent.backpack.push(transferredItem);
      return true;
  }

  askForItem(item, targetCharacter) {
      const targetAgent = targetCharacter.getAgent('item');
      if(this.transferItem(item, targetAgent, this)) {
          return t('askedForItem', 'You asked {1} for {0} and received it.', item.name, targetCharacter.name);
      }
      return '';
  }

  takeItemFrom(item, targetCharacter) {
      const targetAgent = targetCharacter.getAgent('item');
      if(this.transferItem(item, targetAgent, this)) {
          return t('tookItemFrom', 'You took {0} from {1}.', item.name, targetCharacter.name);
      }
      return '';
  }

  giveItem(item, targetCharacter) {
      const targetAgent = targetCharacter.getAgent('item');
      if(this.transferItem(item, this, targetAgent)) {
          return t('gaveItemTo', 'You gave {0} to {1}.', item.name, targetCharacter.name);
      }
      return '';
  }

  putItemOn(item, targetCharacter) {
      const targetAgent = targetCharacter.getAgent('item');
      if(this.transferItem(item, this, targetAgent)) {
          return t('putItemOn', 'You placed {0} on {1}.', item.name, targetCharacter.name);
      }
      return '';
  }

  serialize() {
    return {
      backpackItemIds: this.backpack.map((item) => item.id),
    };
  }

  deserialize(data, context) {
    if (data.backpack) { // For backward compatibility with old saves
      this.backpack = data.backpack.map((itemData) =>
        Item.deserialize(itemData)
      );
      return;
    }
    if (data.backpackItemIds) {
      const itemSystem = context.itemSystem;
      if (!itemSystem) {
        console.error('Item system not provided during deserialization');
        return;
      }
      const itemDefinitions = itemSystem.engine.libraryData.items;
      if (!itemDefinitions) {
        console.error('Item definitions not available during deserialization');
        this.backpack = [];
        return;
      }

      this.backpack = data.backpackItemIds
        .map((itemId) => {
          const itemData = itemDefinitions[itemId];
          if (itemData) {
            return new Item(
              itemId,
              itemData.name,
              itemData.isUsable,
              itemData.equipmentSlot || null,
              itemData.stats || {},
              itemData.content || '',
              itemData.meta ? { ...itemData.meta } : {} // Deep copy meta to prevent shared object reference
            );
          }
          console.warn(`Item definition not found for ID: ${itemId}`);
          return null;
        })
        .filter(Boolean);
    }
  }
}