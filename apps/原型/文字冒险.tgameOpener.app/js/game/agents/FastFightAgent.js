import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class FastFightAgent extends Agent {
  constructor(character, { life, maxLife, attack, armor, level, exp }) {
    super(character);
    this.life = life;
    this._baseMaxLife = maxLife;
    this.attack = attack;
    this.armor = armor;
    this.level = level;
    this.exp = exp;
    this.currentAction = null; 
    this.actionStartValue = 0;
    this.expBoostMultiplier = 1;
    this.expBoostEndTick = 0;
  }

  get effectiveAttack() {
    let total = this.attack;
    const equipmentAgent = this.character.getAgent('equipment');
    if (equipmentAgent) {
      for (const item of equipmentAgent.slots.values()) {
        if (item && item.stats && item.stats.attack) {
          total += item.stats.attack;
        }
      }
    }
    return total;
  }
  
  get effectiveArmor() {
    let total = this.armor;
    const equipmentAgent = this.character.getAgent('equipment');
    if (equipmentAgent) {
      for (const item of equipmentAgent.slots.values()) {
        if (item && item.stats && item.stats.armor) {
          total += item.stats.armor;
        }
      }
    }
    return total;
  }

  get maxLife() {
    let total = this._baseMaxLife;
    const equipmentAgent = this.character.getAgent('equipment');
    if (equipmentAgent) {
      for (const item of equipmentAgent.slots.values()) {
        if (item && item.stats && item.stats.life) {
          total += item.stats.life;
        }
      }
    }
    return total;
  }

  isBusyContinuously() {
    return this.currentAction !== null;
  }

  getDisplayProperties() {
    const xpToNextLevel = this.level * 100;
    
    const attackBonus = this.effectiveAttack - this.attack;
    const armorBonus = this.effectiveArmor - this.armor;
    
    const attackDisplay = attackBonus > 0 ? `${this.attack} (+${attackBonus})` : `${this.attack}`;
    const armorDisplay = armorBonus > 0 ? `${this.armor} (+${armorBonus})` : `${this.armor}`;

    let expDisplay = `${Math.floor(this.exp)} / ${xpToNextLevel}`;
    if (this.expBoostMultiplier > 1) {
        expDisplay += ` (x${this.expBoostMultiplier.toFixed(2)})`;
    }

    return [
      {
        systemName: t('fastFightSystem', 'Combat'),
        properties: [
          { key: t('level', 'Level'), value: `${this.level}` },
          { key: t('experience', 'Experience'), value: expDisplay },
          { key: t('life', 'Life'), value: `${Math.round(this.life)} / ${this.maxLife}` },
          { key: t('attack', 'Attack'), value: attackDisplay },
          { key: t('armor', 'Armor'), value: armorDisplay },
        ],
      },
    ];
  }

  getAvailableActions(engine) {
    if (this.isBusyContinuously()) {
        return [{
            id: 'fastfight.stop',
            text: t('stopAction', 'Stop'),
            system: t('fastFightSystem', 'Combat'),
            timeCost: 0,
            disabled: false,
            execute: (engine, character) => {
                let message = '';
                if (this.currentAction === 'resting') {
                    const gained = Math.round(this.life - this.actionStartValue);
                    message = t('stoppedResting', 'You stopped resting and recovered {0} life.', gained);
                } else if (this.currentAction === 'practicing') {
                    const gained = Math.floor(this.exp - this.actionStartValue);
                    message = t('stoppedPracticing', 'You stopped practicing and gained {0} experience.', gained);
                }
                this.currentAction = null;
                this.actionStartValue = 0;
                this.expBoostMultiplier = 1;
                this.expBoostEndTick = 0;
                character.busyUntilTick = engine.systems.get('time').ticks;
                return message;
            }
        }];
    }

    const geoAgent = this.character.getAgent('geo');
    const othersInLocation = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
    const canChallenge = othersInLocation.length > 0;
    const itemAgent = this.character.getAgent('item');
    const businessAgent = this.character.getAgent('business');
    const canWager = (itemAgent && itemAgent.backpack.length > 0) || (businessAgent && businessAgent.deposit > 0);

    return [
      {
        id: 'fastfight.rest',
        text: t('restAction', 'Rest'),
        system: t('fastFightSystem', 'Combat'),
        timeCost: 0,
        disabled: this.life >= this.maxLife,
        execute: (engine, character) => {
            this.currentAction = 'resting';
            this.actionStartValue = this.life;
            character.busyUntilTick = Infinity;
            return t('resting', 'You begin resting to restore life.');
        }
      },
      {
        id: 'fastfight.practice',
        text: t('practiceAction', 'Practice'),
        system: t('fastFightSystem', 'Combat'),
        timeCost: 0,
        execute: (engine, character) => {
            this.currentAction = 'practicing';
            this.actionStartValue = this.exp;
            character.busyUntilTick = Infinity;
            return t('practicing', 'You begin practicing to gain experience.');
        }
      },
      {
        id: 'fastfight.challenge',
        text: t('challengeAction', 'Challenge...'),
        system: t('fastFightSystem', 'Combat'),
        timeCost: 10,
        disabled: !canChallenge || !canWager,
        parameters: [
          {
            name: 'targetCharacter',
            type: 'GameCharacter',
            source: async (engine, character) => {
              const geo = character.getAgent('geo');
              return (geo ? geo.getAgentsInSameLocation(engine.characters) : []).map(c => {
                  c.text = c.name; return c;
              });
            }
          },
          {
            name: 'wagerType',
            type: 'string',
            description: t('selectWagerType', 'Select wager type...'),
            source: async (engine, character) => {
                const business = character.getAgent('business');
                const items = character.getAgent('item');
                const choices = [];
                if (business && business.deposit > 0) choices.push({ id: 'money', text: t('wagerTypeMoney', 'Money') });
                if (items && items.backpack.length > 0) choices.push({ id: 'item', text: t('wagerTypeItem', 'Item') });
                return choices;
            }
          },
          {
            name: 'wager',
            type: 'any',
            description: 'The wager for the challenge.',
            source: async (engine, character, resolvedParams) => {
                if (resolvedParams.wagerType.id === 'money') {
                    const business = character.getAgent('business');
                    const amounts = [10, 50, 100, 500, 1000].filter(a => business.deposit >= a);
                    if (amounts.length === 0 && business.deposit > 0) return [{ id: business.deposit, text: t('currencyAmount', '{0}', business.deposit) }];
                    return amounts.map(a => ({ id: a, text: t('currencyAmount', '{0}', a) }));
                } else { // item
                    const itemAgent = character.getAgent('item');
                    return itemAgent.backpack.map(i => { i.text = i.name; return i; });
                }
            }
          }
        ],
        execute: (engine, character, params) => {
            const { targetCharacter, wager } = params;
            const fightAgent = character.getAgent('fastfight');
            const defenderAgent = targetCharacter.getAgent('fastfight');
            const challengerBusiness = character.getAgent('business');
            const defenderBusiness = targetCharacter.getAgent('business');
            const challengerItems = character.getAgent('item');
            const defenderItems = targetCharacter.getAgent('item');
            const businessSystem = engine.systems.get('business');

            if (!defenderAgent || !defenderBusiness || !defenderItems) {
                return t('targetCannotAcceptChallenge', '{0} cannot accept a challenge.', targetCharacter.name);
            }
            
            const isMoneyWager = typeof wager.id === 'number';
            const wagerAmount = isMoneyWager ? wager.id : null;
            const wagerItem = !isMoneyWager ? wager : null;

            if (isMoneyWager) {
                if (challengerBusiness.deposit < wagerAmount) return t('notEnoughWagerMoney', 'You do not have enough money for this wager.');
                challengerBusiness.deposit -= wagerAmount;
            } else {
                const itemIndex = challengerItems.backpack.findIndex(i => i.id === wagerItem.id);
                if (itemIndex === -1) return t('youNoLongerHaveItem', 'You no longer have this item.');
                challengerItems.backpack.splice(itemIndex, 1);
            }

            const { result, log, finalChallengerLife, finalDefenderLife } = engine.systems.get('fastfight').resolveChallenge(character, targetCharacter);

            fightAgent.life = finalChallengerLife;
            defenderAgent.life = finalDefenderLife;

            if (fightAgent.life <= 0) fightAgent.life = 1;
            if (defenderAgent.life <= 0) defenderAgent.life = 1;

            let logHtml = `<table class="fight-log-table"><caption>${t('fightLogTitle', 'Fight Log')}</caption><thead><tr><th>${t('fightLogRound', 'Round')}</th><th>${t('fightLogAttacker', 'Attacker')}</th><th>${t('fightLogAction', 'Action')}</th><th>${t('fightLogTarget', 'Target')}</th><th>${t('fightLogDamage', 'Damage')}</th><th>${t('fightLogTargetHealth', 'Target Health')}</th></tr></thead><tbody>`;
            const initialLog = log.find(l => l.type === 'start');
            if (initialLog) logHtml += `<tr><td colspan="6" class="fight-log-event">${initialLog.text}</td></tr>`;
            for (const entry of log) {
                if (entry.type) continue;
                logHtml += `<tr><td>${entry.round}</td><td>${entry.attacker}</td><td>${t('fightActionAttacks', 'Attacks')}</td><td>${entry.defender}</td><td>${entry.damage}</td><td>${entry.defenderHp}</td></tr>`;
            }
            const endLog = log.find(l => l.type === 'end');
            if (endLog) logHtml += `<tr><td colspan="6" class="fight-log-event">${endLog.text}</td></tr>`;
            logHtml += `</tbody></table>`;

            let outcomeMessage = '';

            if (result === 'win') {
                if (isMoneyWager) {
                    challengerBusiness.deposit += wagerAmount;
                    const defenderWager = Math.min(defenderBusiness.deposit, wagerAmount);
                    defenderBusiness.deposit -= defenderWager;
                    challengerBusiness.deposit += defenderWager;
                    outcomeMessage = t('challengeWon', 'You won the challenge against {0}! You receive {1}.', targetCharacter.name, t('currencyAmount', '{0}', defenderWager));
                } else {
                    challengerItems.backpack.push(wagerItem);
                    const defenderItemIndex = defenderItems.backpack.findIndex(i => i.id === wagerItem.id);
                    if (defenderItemIndex !== -1) {
                        const [wonItem] = defenderItems.backpack.splice(defenderItemIndex, 1);
                        challengerItems.backpack.push(wonItem);
                        outcomeMessage = t('challengeWon', 'You won the challenge against {0}! You receive {1}.', targetCharacter.name, wonItem.name);
                    } else {
                        const price = businessSystem.getPrice(wagerItem);
                        const defenderWager = Math.min(defenderBusiness.deposit, price);
                        defenderBusiness.deposit -= defenderWager;
                        challengerBusiness.deposit += defenderWager;
                        outcomeMessage = t('challengeWonWagerSubstitute', 'You won against {0}! You receive {1} (in place of {2}).', targetCharacter.name, t('currencyAmount', '{0}', defenderWager), wagerItem.name);
                    }
                }
            } else if (result === 'loss') {
                 if (isMoneyWager) {
                    defenderBusiness.deposit += wagerAmount;
                    outcomeMessage = t('challengeLost', 'You lost the challenge against {0}... You lose {1}.', targetCharacter.name, t('currencyAmount', '{0}', wagerAmount));
                } else {
                    defenderItems.backpack.push(wagerItem);
                    outcomeMessage = t('challengeLost', 'You lost the challenge against {0}... You lose {1}.', targetCharacter.name, wagerItem.name);
                }
            } else {
                if (isMoneyWager) {
                    challengerBusiness.deposit += wagerAmount;
                } else {
                    challengerItems.backpack.push(wagerItem);
                }
                outcomeMessage = t('challengeTie', 'The challenge against {0} was a tie.', targetCharacter.name);
            }
            
            return `${logHtml}<br><b>${outcomeMessage}</b>`;
        },
      }
    ];
  }

  serialize() {
    return {
      life: this.life,
      maxLife: this._baseMaxLife,
      attack: this.attack,
      armor: this.armor,
      level: this.level,
      exp: this.exp,
      currentAction: this.currentAction,
      actionStartValue: this.actionStartValue,
      expBoostMultiplier: this.expBoostMultiplier,
      expBoostEndTick: this.expBoostEndTick,
    };
  }

  deserialize(data) {
    this.life = data.life;
    this._baseMaxLife = data.maxLife;
    this.attack = data.attack;
    this.armor = data.armor;
    this.level = data.level;
    this.exp = data.exp;
    this.currentAction = data.currentAction || null;
    this.actionStartValue = data.actionStartValue || 0;
    this.expBoostMultiplier = data.expBoostMultiplier || 1;
    this.expBoostEndTick = data.expBoostEndTick || 0;
  }
}
