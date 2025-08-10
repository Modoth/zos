import { GameSystem } from './GameSystem.js';
import { FastFightAgent } from '../agents/FastFightAgent.js';
import { t } from '../../i18n/i18n.js';

export class FastFightSystem extends GameSystem {
  constructor(engine) {
    super(engine);

    // Game time is 100ms per tick. 3 seconds = 3000ms = 30 ticks.
    const TICKS_FOR_ONE_POINT = 30;

    // Constants for game balance
    this.XP_PER_LEVEL = 100;
    this.LIFE_REGEN_RATE = 1 / TICKS_FOR_ONE_POINT; // life per tick while resting
    this.XP_GAIN_RATE = 1 / TICKS_FOR_ONE_POINT; // xp per tick while practicing
    this.BOOST_DURATION_TICKS = 100; // 10 seconds * (1000ms / 100ms_per_tick)
  }

  init() {
    // any system-wide initialization
  }

  createAgent(character) {
    const defaultStats = { life: 100, maxLife: 100, attack: 10, armor: 5, level: 1, exp: 0 };
    const initialState = this.engine.storyData.initialState[character.id] || {};
    const stats = { ...defaultStats, ...(initialState.stats || {}) };
    return new FastFightAgent(character, stats);
  }

  update(currentTick) {
    // Handle continuous actions for all characters
    for (const character of this.engine.characters) {
      const fightAgent = character.getAgent('fastfight');
      if (!fightAgent) continue;

      if (fightAgent.currentAction === 'resting') {
        if (fightAgent.life < fightAgent.maxLife) {
            fightAgent.life = Math.min(fightAgent.maxLife, fightAgent.life + this.LIFE_REGEN_RATE);
        } else {
            fightAgent.currentAction = null;
            character.busyUntilTick = currentTick;
            if (character === this.engine.player) {
                const gained = Math.round(fightAgent.maxLife - fightAgent.actionStartValue);
                this.engine.playerController.displayMessage(t('stoppedResting', 'You stopped resting and recovered {0} life.', gained));
                fightAgent.actionStartValue = 0;
            }
        }
      } else if (fightAgent.currentAction === 'practicing') {
        // Reset boost if it has expired
        if (currentTick > fightAgent.expBoostEndTick) {
            fightAgent.expBoostMultiplier = 1;
        }

        const gain = this.XP_GAIN_RATE * fightAgent.expBoostMultiplier;
        fightAgent.exp += gain;

        if (fightAgent.exp >= (this.XP_PER_LEVEL * fightAgent.level)) {
            fightAgent.exp -= (this.XP_PER_LEVEL * fightAgent.level);
            fightAgent.level++;
            fightAgent._baseMaxLife += 10;
            fightAgent.attack += 2;
            fightAgent.armor += 1;
            fightAgent.life = fightAgent.maxLife;

            if (character === this.engine.player) {
                this.engine.playerController.displayMessage(t('youHaveLeveledUp', 'You have leveled up to level {0}!', fightAgent.level));
            }
        }
      }
    }
  }

  handleQuizResult(character, isCorrect) {
      const fightAgent = character.getAgent('fastfight');
      if (!fightAgent) return;
      const currentTick = this.engine.systems.get('time').ticks;

      if (isCorrect) {
          if (currentTick > fightAgent.expBoostEndTick) {
              // Start a new boost
              fightAgent.expBoostMultiplier = 1.2;
          } else {
              // Stack the existing boost
              fightAgent.expBoostMultiplier *= 1.2;
          }
          fightAgent.expBoostEndTick = currentTick + this.BOOST_DURATION_TICKS;
      } else {
          // Incorrect answer resets the boost
          fightAgent.expBoostMultiplier = 1;
          fightAgent.expBoostEndTick = 0;
      }
  }

  resolveChallenge(challenger, defender) {
    const challengerAgent = challenger.getAgent('fastfight');
    const defenderAgent = defender.getAgent('fastfight');
    const log = [];

    let challengerHp = challengerAgent.life;
    let defenderHp = defenderAgent.life;

    log.push({ type: 'start', text: t('fightStarts', 'A fight between {0} and {1} begins!', challenger.name, defender.name) });

    for (let round = 1; round <= 10; round++) {
        let damageToDefender = Math.max(1, challengerAgent.effectiveAttack - defenderAgent.effectiveArmor + Math.floor(Math.random() * 6 - 3));
        defenderHp -= damageToDefender;
        log.push({
            round,
            attacker: challenger.name,
            defender: defender.name,
            damage: damageToDefender,
            defenderHp: Math.max(0, Math.round(defenderHp))
        });
        if (defenderHp <= 0) {
            log.push({ type: 'end', text: t('characterDefeated', '{0} was defeated!', defender.name) });
            break;
        }

        let damageToChallenger = Math.max(1, defenderAgent.effectiveAttack - challengerAgent.effectiveArmor + Math.floor(Math.random() * 6 - 3));
        challengerHp -= damageToChallenger;
        log.push({
            round,
            attacker: defender.name,
            defender: challenger.name,
            damage: damageToChallenger,
            defenderHp: Math.max(0, Math.round(challengerHp))
        });
        if (challengerHp <= 0) {
            log.push({ type: 'end', text: t('characterDefeated', '{0} was defeated!', challenger.name) });
            break;
        }
    }

    let result;
    if (challengerHp <= 0) {
        result = 'loss';
    } else if (defenderHp <= 0) {
        result = 'win';
    } else {
        result = challengerHp > defenderHp ? 'win' : (defenderHp > challengerHp ? 'loss' : 'tie');
    }

    return { result, log, finalChallengerLife: challengerHp, finalDefenderLife: defenderHp };
  }

  serialize() {
    return {};
  }

  deserialize(data) {
  }
}
