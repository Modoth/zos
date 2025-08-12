import { ControllerAgent } from './ControllerAgent.js';

export class StaticControllerAgent extends ControllerAgent {
  async takeTurn(engine) {
    // Static characters do nothing on their turn.
    return Promise.resolve();
  }
}
