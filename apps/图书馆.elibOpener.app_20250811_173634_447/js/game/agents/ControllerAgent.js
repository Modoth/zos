import { Agent } from './Agent.js';

export class ControllerAgent extends Agent {
    constructor(character) {
        super(character);
    }

    async takeTurn(engine) {
        throw new Error("Method 'takeTurn()' must be implemented.");
    }

    handleEvent(event) {
        // To be implemented by subclasses
    }
}
