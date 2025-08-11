import { Controller } from './Controller.js';

// A controller for characters that do not take turns, such as bookshelves.
export class StaticController extends Controller {
  async takeTurn(character, engine) {
    // Static characters do nothing on their turn.
    return Promise.resolve();
  }
}
