import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';
import { Item } from '../items/Item.js';

export class EquipmentAgent extends Agent {
  constructor(character, definedSlots) {
    super(character);
    this.slots = new Map();
    definedSlots.forEach(slotName => this.slots.set(slotName, null));
  }
  
  isBusyContinuously() {
      const fightAgent = this.character.getAgent('fastfight');
      return fightAgent && fightAgent.isBusyContinuously();
  }

  getAvailableActions(engine) {
    if (this.isBusyContinuously()) {
        return [];
    }

    const itemAgent = this.character.getAgent('item');
    if (!itemAgent) return [];

    const equippableItems = itemAgent.backpack.filter(item => item.equipmentSlot);
    const equippedItems = Array.from(this.slots.values()).filter(Boolean);

    return [
      {
        id: 'equipment.equip',
        text: t('equipItemAction', 'Equip...'),
        system: t('equipmentSystem', 'Equipment'),
        timeCost: 0,
        disabled: equippableItems.length === 0,
        parameters: [
          {
            name: 'itemToEquip',
            type: 'Item',
            source: async () => equippableItems.map(i => { i.text = i.name; return i; })
          }
        ],
        execute: (engine, character, params) => {
          const { itemToEquip } = params;
          const slot = itemToEquip.equipmentSlot;

          if (!this.slots.has(slot)) {
            return t('notEquippable', 'This item is not equippable.');
          }
          
          const itemInBackpackIndex = itemAgent.backpack.findIndex(i => i.id === itemToEquip.id);
          if (itemInBackpackIndex === -1) return '';
          
          const [itemFromBackpack] = itemAgent.backpack.splice(itemInBackpackIndex, 1);
          
          const currentlyEquipped = this.slots.get(slot);
          if (currentlyEquipped) {
            itemAgent.backpack.push(currentlyEquipped);
          }
          
          this.slots.set(slot, itemFromBackpack);

          return currentlyEquipped
            ? t('youEquippedAndReplaced', 'You equipped {0}, replacing {1}.', itemFromBackpack.name, currentlyEquipped.name)
            : t('youEquipped', 'You equipped {0}.', itemFromBackpack.name);
        }
      },
      {
        id: 'equipment.unequip',
        text: t('unequipItemAction', 'Unequip...'),
        system: t('equipmentSystem', 'Equipment'),
        timeCost: 0,
        disabled: equippedItems.length === 0,
        parameters: [
          {
            name: 'itemToUnequip',
            type: 'Item',
            source: async () => equippedItems.map(i => { i.text = i.name; return i; })
          }
        ],
        execute: (engine, character, params) => {
          const { itemToUnequip } = params;
          const slot = itemToUnequip.equipmentSlot;
          
          if (!this.slots.has(slot) || this.slots.get(slot) !== itemToUnequip) {
            return '';
          }
          
          this.slots.set(slot, null);
          itemAgent.backpack.push(itemToUnequip);
          
          return t('youUnequipped', 'You unequipped {0}.', itemToUnequip.name);
        }
      }
    ];
  }

  getDisplayProperties() {
    const properties = [];
    const slotNames = {
        weapon: t('slotWeapon', 'Weapon'),
        armor: t('slotArmor', 'Armor'),
        accessory: t('slotAccessory', 'Accessory'),
    };
    for(const [slot, item] of this.slots.entries()) {
        properties.push({
            key: slotNames[slot] || slot,
            value: item ? item.name : t('noSlot', 'None'),
        });
    }

    return [{
      systemName: t('equipmentSystem', 'Equipment'),
      properties: properties,
    }];
  }

  serialize() {
    const serializedSlots = {};
    for (const [slot, item] of this.slots.entries()) {
      serializedSlots[slot] = item ? item.serialize() : null;
    }
    return { slots: serializedSlots };
  }

  deserialize(data) {
    if (data.slots) {
      for (const [slot, itemData] of Object.entries(data.slots)) {
        this.slots.set(slot, itemData ? Item.deserialize(itemData) : null);
      }
    }
  }
}
