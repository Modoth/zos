import { ItemAgent } from './agents/ItemAgent.js';
import { GeoSystem } from './systems/GeoSystem.js';
import { ItemSystem } from './systems/ItemSystem.js';
import { TimeSystem } from './systems/TimeSystem.js';
import { ControllerSystem } from './systems/ControllerSystem.js';
import { BuildSystem } from './systems/BuildSystem.js';
import { GameCharacter } from './GameCharacter.js';
import { t } from '../i18n/i18n.js';

export class GameEngine {
  constructor(libraryData) {
    this.libraryData = libraryData;
    this.systems = new Map();
    this.characters = [];
    this.player = null;
    this.isRunning = false;
    this.playerTurnInProgress = false;
  }

  start(playerController) {
    this.registerSystem('controller', new ControllerSystem(this));
    this.systems.get('controller').setPlayerController(playerController);

    this.registerSystem('time', new TimeSystem(this));
    this.registerSystem('geo', new GeoSystem(this));
    this.registerSystem('item', new ItemSystem(this));
    this.registerSystem('build', new BuildSystem(this));

    this.initSystems();
    this.createCharacters();

    playerController.displayMessage(t('welcome'));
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
    // Create all characters from the single 'characters' list in libraryData
    if (!this.libraryData.characters) {
      console.error('libraryData.characters is missing!');
      return;
    }

    this.libraryData.characters.forEach(data => {
      // Use name directly, no i18n
      const character = new GameCharacter(data.id, data.name, data.type);
      this.characters.push(character);

      // Check if this is the player character by looking for the player controller agent
      if (data.agents && data.agents.includes('controller.player')) {
        this.player = character;
      }
    });

    if (!this.player) {
      throw new Error("No player character found in libraryData. A character must have 'controller.player' in its agents list.");
    }

    // Add agents to all characters
    for (const character of this.characters) {
      const storyCharData = this.libraryData.characters.find(d => d.id === character.id);
      
      const agentKeys = storyCharData?.agents;

      if (agentKeys) {
        for (const agentKey of agentKeys) {
          const [systemName, subtype] = agentKey.split('.');
          const system = this.systems.get(systemName);
          if (system) {
            const result = system.createAgent(character, subtype);
            if (result) {
              character.addAgent(result.key, result.agent);
            }
          }
        }
      }
    }
  }

  async run() {
    this.isRunning = true;
    const timeSystem = this.systems.get('time');

    while (this.isRunning) {
        await timeSystem.update();
        const currentTick = timeSystem.ticks;

        // Fire any time-based events in other systems
        for (const [type, system] of this.systems.entries()) {
            if (type !== 'time' && typeof system.update === 'function') {
                system.update(currentTick);
            }
        }
        
        // Process AI turns for this tick
        for (const character of this.characters) {
            if (character !== this.player && !character.isBusy(currentTick)) {
                await character.getAgentBySystem('controller')?.takeTurn(this);
            }
        }

        // Handle player turn
        if (this.playerTurnInProgress) {
            // A turn UI is already active, do nothing and let it resolve.
        } else {
            this.playerTurnInProgress = true;
            await this.player.getAgentBySystem('controller').takeTurn(this)
                .finally(() => {
                    this.playerTurnInProgress = false;
                });
        }
    }
  }

  getCharactersInLocation(location) {
    if (!location) return [];
    return this.characters.filter((c) => {
      const geoAgent = c.getAgentBySystem('geo');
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
    this.isRunning = false;

    // Deserialize Systems
    this.registerSystem('controller', new ControllerSystem(this));
    this.systems.get('controller').setPlayerController(playerController);
    
    const timeSystem = new TimeSystem(this);
    timeSystem.deserialize(state.systems.time || {});
    this.registerSystem('time', timeSystem);

    const geoSystem = new GeoSystem(this);
    geoSystem.deserialize(state.systems.geo || {});
    this.registerSystem('geo', geoSystem);

    const itemSystem = new ItemSystem(this);
    itemSystem.deserialize(state.systems.item || {});
    this.registerSystem('item', itemSystem);

    this.registerSystem('build', new BuildSystem(this));

    const context = { world: geoSystem.world, itemSystem: itemSystem };

    // Deserialize Characters
    this.characters = state.characters.map((charData) => {
      const character = new GameCharacter(charData.id, charData.name, charData.type);
      character.busyUntilTick = charData.busyUntilTick || 0;
      character.isReading = charData.isReading || false;
      character.readingStartTick = charData.readingStartTick || 0;
      if (charData.isPlayer) this.player = character;
      return character;
    });

    // Deserialize Agents
    this.characters.forEach(character => {
        const charData = state.characters.find(cd => cd.id === character.id);
        for (const [key, agentData] of Object.entries(charData.agents)) {
            const [systemName, subtype] = key.split('.');
            const system = this.systems.get(systemName);
            if (system) {
                const result = system.createAgent(character, subtype);
                if (result) {
                    if (systemName === 'time') {
                        result.agent.timeSystem = system;
                    }
                    result.agent.deserialize(agentData, context);
                    character.addAgent(key, result.agent);
                }
            } else {
                console.warn(`System '${systemName}' not found for agent deserialization.`);
            }
        }
    });
    
    // After agents and their items are loaded, link readingItem
    this.characters.forEach(character => {
        const charData = state.characters.find(cd => cd.id === character.id);
        if (charData.readingItemId) {
            const itemAgent = character.getAgent('item');
            if (itemAgent) {
                character.readingItem = itemAgent.backpack.find(i => i.id === charData.readingItemId);
            }
        }
    });

    this.run();
  }
}
