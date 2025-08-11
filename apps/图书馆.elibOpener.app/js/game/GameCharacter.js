export class GameCharacter {
    constructor(id, name, type) {
        this.id = id;
        this.name = name;
        this.type = type || 'person';
        this.agents = new Map(); // Key is unique string (e.g. 'geo', 'controller.ai'), value is Agent instance
        this.busyUntilTick = 0;
        this.isReading = false;
        this.readingItem = null;
        this.readingStartTick = 0;

        // Calculated property, not serialized. Represents average progress of items.
        this.averageItemProgress = null;
    }

    addAgent(key, agent) {
        if (typeof key !== 'string' || !agent) {
            console.error('Invalid call to addAgent:', { key, agent });
            return;
        }
        this.agents.set(key, agent);
    }

    getAgent(key) {
        return this.agents.get(key);
    }

    getAgentsBySystem(systemName) {
        const results = [];
        for (const [key, agent] of this.agents.entries()) {
            if (key === systemName || key.startsWith(systemName + '.')) {
                results.push(agent);
            }
        }
        return results;
    }

    getAgentBySystem(systemName) {
        for (const [key, agent] of this.agents.entries()) {
            if (key === systemName || key.startsWith(systemName + '.')) {
                return agent;
            }
        }
        return null;
    }

    isBusy(currentTick) {
        return currentTick < this.busyUntilTick || this.isReading;
    }

    serialize(isPlayer = false) {
        const serializedAgents = {};
        for (const [key, agent] of this.agents.entries()) {
            serializedAgents[key] = agent.serialize();
        }

        return {
            id: this.id,
            name: this.name,
            type: this.type,
            isPlayer: isPlayer,
            agents: serializedAgents,
            busyUntilTick: this.busyUntilTick,
            isReading: this.isReading,
            readingItemId: this.readingItem ? this.readingItem.id : null,
            readingStartTick: this.readingStartTick
            // Note: averageItemProgress is NOT serialized
        };
    }
}
