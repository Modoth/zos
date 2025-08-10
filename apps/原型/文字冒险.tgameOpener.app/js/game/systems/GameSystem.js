export class GameSystem {
    constructor(engine) {
        this.engine = engine;
    }

    init() {}

    update(currentTick) {}

    createAgent(character) {
        return null;
    }

    serialize() {
        return {};
    }

    deserialize(data, context) {}
}
