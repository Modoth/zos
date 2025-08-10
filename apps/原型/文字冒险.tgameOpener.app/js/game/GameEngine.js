import { AIController } from './controllers/AIController.js';
import { t } from '../i18n/i18n.js';
import { GeoSystem } from './systems/GeoSystem.js';
import { ItemSystem } from './systems/ItemSystem.js';
import { TimeSystem } from './systems/TimeSystem.js';
import { BusinessSystem } from './systems/BusinessSystem.js';
import { FastFightSystem } from './systems/FastFightSystem.js';
import { EquipmentSystem } from './systems/EquipmentSystem.js';
import { GameCharacter } from './GameCharacter.js';

export class GameEngine {
  constructor(storyData) {
    this.storyData = storyData;
    this.systems = new Map();
    this.characters = [];
    this.player = null;
    this.playerController = null;
    this.isRunning = false;
    this.playerTurnInProgress = false;
  }

  start(playerController) {
    this.playerController = playerController;
    this.registerSystem('time', new TimeSystem(this));
    this.registerSystem('geo', new GeoSystem(this));
    this.registerSystem('item', new ItemSystem(this));
    this.registerSystem('business', new BusinessSystem(this));
    this.registerSystem('fastfight', new FastFightSystem(this));
    this.registerSystem('equipment', new EquipmentSystem(this));

    this.initSystems();
    this.createCharacters();

    this.playerController.displayMessage(t('welcome'));
    this.run();
  }

  registerSystem(type, system) {
    this.systems.set(type, system);
  }

  initSystems() {
    for (const system of this.systems.values()) {
      system.init();
    }
  }

  createCharacters() {
    // Create Player
    this.player = new GameCharacter(this.storyData.player.id, t(this.storyData.player.id, this.storyData.player.name), this.playerController);
    this.playerController.character = this.player;
    this.characters.push(this.player);

    // Create NPCs
    this.storyData.npcs.forEach(data => {
      const controller = new AIController();
      const npc = new GameCharacter(data.id, t(data.id, data.name), controller);
      controller.character = npc;
      this.characters.push(npc);
    });

    // Add agents to all characters
    for (const character of this.characters) {
      for (const [type, system] of this.systems.entries()) {
        character.addAgent(type, system.createAgent(character));
      }
    }
  }

  async run() {
    this.isRunning = true;
    const timeSystem = this.systems.get('time');

    while (this.isRunning) {
        // 1. timeSystem.update handles the delay and conditionally increments ticks.
        await timeSystem.update();
        const currentTick = timeSystem.ticks;

        // 2. If the game is paused, we skip game logic updates (AI, other systems).
        // We proceed to player turn logic so they can see UI and unpause.
        if (!timeSystem.isPaused) {
            // Fire any time-based events in other systems
            for (const [type, system] of this.systems.entries()) {
                if (type !== 'time' && typeof system.update === 'function') {
                    system.update(currentTick);
                }
            }
            
            // Process AI turns for this tick
            for (const character of this.characters) {
                if (character !== this.player && !character.isBusy(currentTick)) {
                    await character.controller.takeTurn(character, this);
                }
            }
        }

        // 3. Handle player turn (this logic now runs every loop to allow pausing/unpausing)
        const isContinuous = this.player.isContinuouslyBusy();
        
        // The check for player busyness is now implicitly handled by agents disabling their actions,
        // so the player's turn UI can always be triggered.
        if (this.playerTurnInProgress) {
            // A turn UI is already active, do nothing and let it resolve.
        } else {
            // Player is free, busy, resting, or paused. Always give them a chance to act
            // (e.g., to see the 'Stop' or 'Resume' button).
            this.playerTurnInProgress = true;
            const turnPromise = this.playerController.takeTurn(this.player, this)
                .finally(() => {
                    this.playerTurnInProgress = false;
                });
            
            // Only wait for player input if the game is meant to be blocked by it.
            if (!isContinuous && !timeSystem.isPaused) {
                await turnPromise;
            }
            // If isContinuous (resting/practicing) or paused, we DON'T await.
            // The game loop ticks on (or attempts to), and the UI remains responsive.
        }
    }
  }

  getCharactersInLocation(location) {
    if (!location) return [];
    return this.characters.filter((c) => {
      const geoAgent = c.getAgent('geo');
      return geoAgent && geoAgent.location && geoAgent.location.id === location.id;
    });
  }

  serialize() {
    const serializedSystems = {};
    for (const [type, system] of this.systems.entries()) {
      serializedSystems[type] = system.serialize();
    }

    return {
      systems: serializedSystems,
      characters: this.characters.map((c) => c.serialize(c === this.player)),
    };
  }

  deserialize(state, playerController) {
    this.playerController = playerController;
    this.isRunning = false;

    // Deserialize Systems
    const timeSystem = new TimeSystem(this);
    timeSystem.deserialize(state.systems.time || {});
    this.registerSystem('time', timeSystem);

    const geoSystem = new GeoSystem(this);
    geoSystem.deserialize(state.systems.geo || {});
    this.registerSystem('geo', geoSystem);
    const worldContext = { world: geoSystem.world };

    const itemSystem = new ItemSystem(this);
    itemSystem.deserialize(state.systems.item || {});
    this.registerSystem('item', itemSystem);

    const businessSystem = new BusinessSystem(this);
    businessSystem.deserialize(state.systems.business || {});
    this.registerSystem('business', businessSystem);

    const fastFightSystem = new FastFightSystem(this);
    fastFightSystem.deserialize(state.systems.fastfight || {});
    this.registerSystem('fastfight', fastFightSystem);

    const equipmentSystem = new EquipmentSystem(this);
    equipmentSystem.deserialize(state.systems.equipment || {});
    this.registerSystem('equipment', equipmentSystem);

    // Deserialize Characters
    this.characters = state.characters.map((charData) => {
      const isPlayer = charData.isPlayer;
      const controller = isPlayer ? this.playerController : new AIController();
      const character = new GameCharacter(charData.id, charData.name, controller);
      controller.character = character; // Set character reference
      character.busyUntilTick = charData.busyUntilTick || 0;

      for (const [type, agentData] of Object.entries(charData.agents)) {
        const system = this.systems.get(type);
        if (system) {
          const agent = system.createAgent(character);
          // For TimeAgent, we need to pass the system instance
          if (type === 'time') {
             agent.timeSystem = system;
          }
          agent.deserialize(agentData, worldContext);
          character.addAgent(type, agent);
        } else {
          console.warn(`System '${type}' not found for agent deserialization.`);
        }
      }
      if (isPlayer) this.player = character;
      return character;
    });
    this.run();
  }
}
