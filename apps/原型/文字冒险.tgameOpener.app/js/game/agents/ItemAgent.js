import { Item } from '../items/Item.js';
import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class ItemAgent extends Agent {
  constructor(character) {
    super(character);
    this.backpack = [];
  }

  getAvailableActions(engine) {
    const fightAgent = this.character.getAgent('fastfight');
    if (fightAgent && fightAgent.isBusyContinuously()) {
        return [];
    }

    const canDrop = this.backpack.length > 0;
    const canUse = this.backpack.some((i) => i.isUsable);

    const geoAgent = this.character.getAgent('geo');
    const othersInLocation = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
    const canGive = this.backpack.length > 0 && othersInLocation.length > 0;

    return [
      {
        id: 'item.drop',
        text: t('dropItemAction', 'Drop...'),
        system: t('itemSystem', 'Items'),
        timeCost: 0, // Instant action
        disabled: !canDrop,
        parameters: [
          {
            name: 'item',
            type: 'Item',
            description: 'The item to be dropped from the backpack.',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack.map((i) => {
                i.text = i.name;
                return i;
              });
            },
          },
        ],
        execute: (engine, character, params) => this.dropItem(params.item),
      },
      {
        id: 'item.use',
        text: t('useItemAction', 'Use...'),
        system: t('itemSystem', 'Items'),
        timeCost: 0, // Instant action
        disabled: !canUse,
        parameters: [
          {
            name: 'item',
            type: 'Item',
            description: 'The usable item to be used from the backpack.',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack
                .filter((i) => i.isUsable)
                .map((i) => {
                  i.text = i.name;
                  return i;
                });
            },
          },
        ],
        execute: (engine, character, params) => this.useItem(params.item),
      },
      {
        id: 'item.give',
        text: t('giveItemAction', 'Give...'),
        system: t('itemSystem', 'Items'),
        timeCost: 1, // Giving an item takes a moment
        disabled: !canGive,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            description: 'The character in the same location to receive the item.',
            source: async (engine, character) => {
              const geoAgent = character.getAgent('geo');
              const others = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
              return others.map(c => {
                  c.text = c.name;
                  return c;
              });
            },
          },
          {
            name: 'item',
            type: 'Item',
            description: 'The item from the backpack to be given.',
            source: async (engine, character) => {
              const itemAgent = character.getAgent('item');
              return itemAgent.backpack.map((i) => {
                  i.text = i.name;
                  return i;
              });
            },
          },
        ],
        execute: (engine, character, params) => this.giveItem(params.item, params.targetCharacter),
      },
    ];
  }

  getDisplayProperties() {
    return [
      {
        systemName: t('itemSystem', 'Items'),
        properties: [
          {
            key: t('backpack', 'Backpack'),
            value:
              this.backpack.length > 0
                ? this.backpack.map((item) => item.name).join(', ')
                : t('empty', 'Empty'),
          },
        ],
      },
    ];
  }

  dropItem(item) {
    if (!item) return '';
    const index = this.backpack.findIndex((i) => i.id === item.id);
    if (index > -1) {
      this.backpack.splice(index, 1);
      return t('droppedItem', 'You dropped {0}.', item.name);
    }
    return '';
  }

  useItem(item) {
    if (!item) return '';
    const index = this.backpack.findIndex((i) => i.id === item.id);
    if (index > -1) {
      this.backpack.splice(index, 1);
      return t('usedItem', 'You used {0}, and it vanished.', item.name);
    }
    return '';
  }

  giveItem(item, targetCharacter) {
    if (!item || !targetCharacter) return '';

    const index = this.backpack.findIndex((i) => i.id === item.id);
    if (index === -1) {
      return ''; // Item not found
    }

    const targetItemAgent = targetCharacter.getAgent('item');
    if (!targetItemAgent) {
      return ''; // Target cannot receive items
    }

    const [givenItem] = this.backpack.splice(index, 1);
    targetItemAgent.backpack.push(givenItem);

    return t('gaveItemTo', 'You gave {0} to {1}.', givenItem.name, targetCharacter.name);
  }

  serialize() {
    return {
      backpack: this.backpack.map((item) => item.serialize()),
    };
  }

  deserialize(data, context) {
    if (data.backpack) {
      this.backpack = data.backpack.map((itemData) =>
        Item.deserialize(itemData)
      );
    }
  }
}
