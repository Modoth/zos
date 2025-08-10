import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class BusinessAgent extends Agent {
  constructor(character, startingDeposit) {
    super(character);
    this.deposit = startingDeposit;
  }

  getDisplayProperties() {
    return [
      {
        systemName: t('businessSystem', 'Business'),
        properties: [
          {
            key: t('deposit', 'Deposit'),
            value: t('currencyAmount', '{0}', this.deposit.toLocaleString()),
          },
        ],
      },
    ];
  }

  getAvailableActions(engine) {
    const fightAgent = this.character.getAgent('fastfight');
    if (fightAgent && fightAgent.isBusyContinuously()) {
        return [];
    }

    const geoAgent = this.character.getAgent('geo');
    const othersInLocation = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
    
    const canInteract = othersInLocation.length > 0;
    if (!canInteract) {
        return [];
    }

    return [
      // Action for the player to BUY from an NPC
      {
        id: 'business.requestBuy',
        text: t('requestBuyAction', 'Buy...'),
        system: t('businessSystem', 'Business'),
        timeCost: 1,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            description: 'The character to buy from.',
            source: async (engine, character) => {
              const geoAgent = character.getAgent('geo');
              const others = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
              return others.filter(c => c.getAgent('item')?.backpack.length > 0)
                           .map(c => { c.text = c.name; return c; });
            },
          },
          {
            name: 'item',
            type: 'Item',
            description: 'The item to buy.',
            source: async (engine, character, resolvedParams) => {
              const targetItemAgent = resolvedParams.targetCharacter.getAgent('item');
              return targetItemAgent.backpack.map(i => {
                const price = engine.systems.get('business').getPrice(i);
                i.text = `${i.name} (${t('currencyAmount', '{0}', price)})`;
                return i;
              });
            },
          },
        ],
        execute: (engine, character, params) => {
          const { targetCharacter, item } = params;
          const businessSystem = engine.systems.get('business');
          const buyerAgent = character.getAgent('business');
          const sellerAgent = targetCharacter.getAgent('business');
          const buyerItemAgent = character.getAgent('item');
          const sellerItemAgent = targetCharacter.getAgent('item');

          if (!sellerAgent || !sellerItemAgent) {
              return t('cannotTrade', '{0} cannot trade.', targetCharacter.name);
          }

          const price = businessSystem.getPrice(item);

          if (buyerAgent.deposit < price) {
            return t('notEnoughMoney', 'Not enough money.');
          }
          
          const sellerItemIndex = sellerItemAgent.backpack.findIndex(i => i.id === item.id);
          if (sellerItemIndex === -1) {
            return t('targetNoLongerHasItem', '{0} no longer has this item.', targetCharacter.name);
          }
          
          buyerAgent.deposit -= price;
          sellerAgent.deposit += price;
          const [boughtItem] = sellerItemAgent.backpack.splice(sellerItemIndex, 1);
          buyerItemAgent.backpack.push(boughtItem);

          return t('youBought', 'You bought {0} for {1} from {2}.', item.name, t('currencyAmount', '{0}', price), targetCharacter.name);
        },
      },
      // Action for the player to SELL to an NPC
      {
        id: 'business.requestSell',
        text: t('requestSellAction', 'Sell...'),
        system: t('businessSystem', 'Business'),
        timeCost: 1,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            description: 'The character to sell to.',
            source: async (engine, character) => {
              const geoAgent = character.getAgent('geo');
              const others = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
              return others.map(c => { c.text = c.name; return c; });
            },
          },
          {
            name: 'item',
            type: 'Item',
            description: 'The item to sell.',
            source: async (engine, character) => {
              const sellerItemAgent = character.getAgent('item');
              if (!sellerItemAgent || sellerItemAgent.backpack.length === 0) return [];
              return sellerItemAgent.backpack.map(i => {
                const price = engine.systems.get('business').getPrice(i);
                i.text = `${i.name} (${t('currencyAmount', '{0}', price)})`;
                return i;
              });
            },
          },
        ],
        execute: (engine, character, params) => {
          const { targetCharacter, item } = params;
          const businessSystem = engine.systems.get('business');
          const sellerAgent = character.getAgent('business');
          const buyerAgent = targetCharacter.getAgent('business');
          const sellerItemAgent = character.getAgent('item');
          const buyerItemAgent = targetCharacter.getAgent('item');
          
          if (!buyerAgent || !buyerItemAgent) {
            return t('cannotTrade', '{0} cannot trade.', targetCharacter.name);
          }

          const price = businessSystem.getPrice(item);

          if (buyerAgent.deposit < price) {
            return t('targetNotEnoughMoney', '{0} does not have enough money.', targetCharacter.name);
          }
          
          const sellerItemIndex = sellerItemAgent.backpack.findIndex(i => i.id === item.id);
          if (sellerItemIndex === -1) {
            return t('youNoLongerHaveItem', 'You no longer have this item.');
          }

          sellerAgent.deposit += price;
          buyerAgent.deposit -= price;
          const [soldItem] = sellerItemAgent.backpack.splice(sellerItemIndex, 1);
          buyerItemAgent.backpack.push(soldItem);

          return t('youSold', 'You sold {0} for {1} to {2}.', item.name, t('currencyAmount', '{0}', price), targetCharacter.name);
        },
      },
    ];
  }

  serialize() {
    return {
      deposit: this.deposit,
    };
  }

  deserialize(data) {
    this.deposit = data.deposit || 0;
  }
}
