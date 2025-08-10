export class GameCharacter {
    constructor(id, name, controller) {
        this.id = id;
        this.name = name;
        this.controller = controller;
        this.agents = new Map(); // Use a map for easy lookup by type
        this.busyUntilTick = 0;
    }

    addAgent(type, agent) {
        this.agents.set(type, agent);
    }

    getAgent(type) {
        return this.agents.get(type);
    }

    isBusy(currentTick) {
        return currentTick < this.busyUntilTick;
    }

    isContinuouslyBusy() {
        const fightAgent = this.getAgent('fastfight');
        return fightAgent ? fightAgent.isBusyContinuously() : false;
    }

    serialize(isPlayer = false) {
        const serializedAgents = {};
        for (const [type, agent] of this.agents.entries()) {
            serializedAgents[type] = agent.serialize();
        }

        return {
            id: this.id,
            name: this.name,
            isPlayer: isPlayer,
            agents: serializedAgents,
            busyUntilTick: this.busyUntilTick
        };
    }
}
