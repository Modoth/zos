let nextId = 0;

export class Location {
    constructor(id, name, description, type) {
        this.id = id || `loc_${nextId++}`;
        this.name = name;
        this.description = description;
        this.type = type;
        this.neighbors = [];
    }

    addNeighbor(location) {
        if (!this.neighbors.some(n => n.id === location.id)) {
            this.neighbors.push(location);
        }
    }

    serialize() {
        return {
            id: this.id,
            name: this.name,
            description: this.description,
            type: this.type,
            neighborIds: this.neighbors.map(n => n.id)
        };
    }

    static deserialize(data) {
        return new Location(data.id, data.name, data.description, data.type);
    }
}
