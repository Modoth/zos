export class Controller {
    constructor() {
        if (this.constructor === Controller) {
            throw new Error("Abstract classes can't be instantiated.");
        }
        this.character = null;
    }

    async takeTurn(character, engine) {
        throw new Error("Method 'takeTurn()' must be implemented.");
    }

    handleEvent(event) {
        // To be implemented by subclasses
    }
}
