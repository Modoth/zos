import { ControllerAgent } from './ControllerAgent.js';

export class PlayerControllerAgent extends ControllerAgent {
    constructor(character, asyncController) {
        super(character);
        this.asyncController = asyncController;
    }

    async takeTurn(engine) {
        return this.asyncController.takeTurn(this.character, engine);
    }

    handleEvent(event) {
        this.asyncController.handleEvent(event);
    }
}
