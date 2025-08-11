import { ControllerAgent } from './ControllerAgent.js';

export class AIControllerAgent extends ControllerAgent {
  constructor(character) {
    super(character);
    this.lastLocationId = null;
  }

  async takeTurn(engine) {
    const character = this.character;
    const timeSystem = engine.systems.get('time');

    // AI has a 1/2 chance of doing nothing each turn, to prevent constant movement
    if (Math.random() < 0.5) {
      character.busyUntilTick = timeSystem.ticks + 1; // It costs 1 tick to 'think' and do nothing.
      return;
    }

    const allActions = Array.from(character.agents.values()).flatMap((agent) =>
      agent.getAvailableActions(engine)
    );

    const geoAgent = character.getAgent('geo');
    const moveAction = allActions.find(a => a.id === 'geo.moveTo' && !a.disabled);

    if (!moveAction || !geoAgent) {
        character.busyUntilTick = timeSystem.ticks + 1;
        return;
    }

    try {
      const param = moveAction.parameters[0];
      let options = await param.source(engine, character);

      if (options.length > 1 && this.lastLocationId) {
        const filteredOptions = options.filter(opt => opt.id !== this.lastLocationId);
        if (filteredOptions.length > 0) {
            options = filteredOptions;
        }
      }

      if (options && options.length > 0) {
        const currentLocationId = geoAgent.location.id;
        const chosenOption = options[Math.floor(Math.random() * options.length)];
        
        moveAction.execute(engine, character, { [param.name]: chosenOption });
        character.busyUntilTick = timeSystem.ticks + (moveAction.timeCost || 1);

        this.lastLocationId = currentLocationId;
      } else {
        character.busyUntilTick = timeSystem.ticks + 1; 
      }
    } catch (error) {
      console.error(`AI character ${character.name} failed to execute move action:`, error);
      character.busyUntilTick = timeSystem.ticks + 1; // Prevent getting stuck
    }
  }

  handleEvent(event) {
    // This method could be expanded for more complex AI behavior,
    // like reacting to the player entering or leaving their location.
  }
}
