export class Agent {
    constructor(character) {
        this.character = character;
    }

    getAvailableActions(engine) {
        return [];
    }

    getDisplayProperties() {
        return [];
    }

    serialize() {
        return {};
    }

    deserialize(data, context) {}
}
