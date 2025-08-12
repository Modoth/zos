import { Item } from '../items/Item.js';
import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

function formatItemNameForChoice(item) {
    let text = item.name;
    const props = [];
    if (item.meta && typeof item.meta.progress !== 'undefined') {
        props.push(`${item.meta.progress}%`);
    }
    if (item.meta && typeof item.meta.readingTime !== 'undefined' && item.meta.readingTime > 0) {
        props.push(`${item.meta.readingTime}t`);
    }
    if (props.length > 0) {
        text += ` (${props.join(', ')})`;
    }
    item.text = text;
    return item;
}

export class ItemAgent extends Agent {
  constructor(character) {
    super(character);
    this.backpack = [];
    this._updateCharacterProgress();
  }

  _updateCharacterProgress() {
    if (this.backpack.length === 0) {
        this.character.averageItemProgress = null;
        return;
    }

    let totalProgress = 0;
    for (const item of this.backpack) {
        if (item.meta && typeof item.meta.progress !== 'undefined') {
            totalProgress += item.meta.progress;
        }
    }
    
    const totalItems = this.backpack.length;
    this.character.averageItemProgress = Math.round(totalProgress / totalItems);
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
                return targetAgent ? targetAgent.backpack.map(formatItemNameForChoice) : [];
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
              return itemAgent.backpack.map(formatItemNameForChoice);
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
        timeCost: 1, // It costs 1 tick to initiate reading, which ends the player's turn.
        disabled: !canUse,
        parameters: [
          {
            name: 'item',
            type: 'Item',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack
                .filter((i) => i.isUsable)
                .map(formatItemNameForChoice);
            },
          },
        ],
        execute: (engine, character, params) => {
            character.isReading = true;
            character.readingStartTick = engine.systems.get('time').ticks;
            const item = params.item;
            character.readingItem = item;
            const agent = this;
            return {
                type: 'read',
                book: item,
                message: t('usedItem', 'You begin reading {0}.', item.name),
                onComplete: async () => {
                    const endTick = engine.systems.get('time').ticks;
                    const startTick = character.readingStartTick;
                    const duration = endTick - startTick;
                    const readItem = character.readingItem;

                    if (readItem) {
                        if (typeof readItem.meta.readingTime !== 'number') {
                            readItem.meta.readingTime = 0;
                        }
                        readItem.meta.readingTime += duration;

                        if (engine.libraryData.items[readItem.id]) {
                            if (!engine.libraryData.items[readItem.id].meta) {
                                engine.libraryData.items[readItem.id].meta = {};
                            }
                            engine.libraryData.items[readItem.id].meta.readingTime = readItem.meta.readingTime;
                        }
                    }

                    character.isReading = false;
                    character.readingItem = null;
                    character.readingStartTick = 0;

                    const playerController = engine.systems.get('controller').playerController;
                    playerController.displayMessage(t('finishedReading', 'You finish reading {0}.', item.name));

                    const progress = await playerController.promptForSlider(
                        t('enterReadingProgress', 'Set reading progress for "{0}":', item.name),
                        item.meta.progress || 0
                    );

                    if (progress !== null) {
                        if (!item.meta) item.meta = {};
                        item.meta.progress = progress;

                        // Also update the definition for persistence
                        if (engine.libraryData.items[item.id]) {
                            if (!engine.libraryData.items[item.id].meta) {
                                engine.libraryData.items[item.id].meta = {};
                            }
                            engine.libraryData.items[item.id].meta.progress = progress;
                        }

                        agent._updateCharacterProgress();
                        playerController.displayMessage(t('progressSaved', 'Progress for "{0}" saved as {1}%.', item.name, progress));
                        playerController.updateUI();
                    }
                }
            };
        },
      },
    ];
  }

  getDisplayProperties() {
    const itemProperties = this.backpack.map(item => {
        const props = [];
        if (item.meta && typeof item.meta.progress === 'number') {
            props.push(`${item.meta.progress}%`);
        }
        if (item.meta && typeof item.meta.readingTime === 'number') {
            props.push(`${item.meta.readingTime} ${t('ticks', 'Ticks')}`);
        }

        return {
            key: item.name,
            value: props.join(' / ')
        };
    });

    if (this.backpack.length === 0) {
        return [{
            systemName: t('backpack', 'Backpack'),
            properties: [{ key: t('backpack', 'Backpack'), value: t('empty', 'Empty') }]
        }];
    }

    return [
      {
        systemName: t('backpack', 'Backpack'),
        properties: itemProperties
      },
    ];
  }

  transferItem(item, fromAgent, toAgent) {
      if (!item || !fromAgent || !toAgent) return false;
      const index = fromAgent.backpack.findIndex((i) => i.id === item.id);
      if (index === -1) return false;
      
      const [transferredItem] = fromAgent.backpack.splice(index, 1);
      toAgent.backpack.push(transferredItem);

      fromAgent._updateCharacterProgress();
      toAgent._updateCharacterProgress();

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
    } else if (data.backpackItemIds) {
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
              itemData.meta || {}
            );
          }
          console.warn(`Item definition not found for ID: ${itemId}`);
          return null;
        })
        .filter(Boolean);
    }
    this._updateCharacterProgress();
  }
}
