let nextId = 0;

export class Location {
    constructor(id, name, description, type, parent = null) {
        this.id = id || `loc_${nextId++}`;
        this.name = name;
        this.description = description;
        this.type = type;
        this.parent = parent;
        this.children = [];
    }

    addChild(location) {
        this.children.push(location);
        location.parent = this;
    }

    serialize() {
        return {
            id: this.id,
            name: this.name,
            description: this.description,
            type: this.type,
            parentId: this.parent ? this.parent.id : null,
            childrenIds: this.children.map(c => c.id)
        };
    }

    static deserialize(data) {
        return new Location(data.id, data.name, data.description, data.type);
    }
}
