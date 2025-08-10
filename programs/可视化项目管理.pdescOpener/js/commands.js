import * as Model from './model.js';

class EventEmitter {
    constructor() { this.listeners = {}; }
    on(event, callback) {
        if (!this.listeners[event]) this.listeners[event] = [];
        this.listeners[event].push(callback);
    }
    emit(event, ...args) {
        if (this.listeners[event]) this.listeners[event].forEach(cb => cb(...args));
    }
}

export class CommandHistory extends EventEmitter {
    constructor() {
        super();
        this.undoStack = [];
        this.redoStack = [];
    }

    execute(command) {
        command.execute();
        this.undoStack.push(command);
        this.redoStack.length = 0; // Clear redo stack
        this.emit('change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    }

    undo() {
        if (!this.canUndo()) return;
        const command = this.undoStack.pop();
        command.undo();
        this.redoStack.push(command);
        this.emit('change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    }

    redo() {
        if (!this.canRedo()) return;
        const command = this.redoStack.pop();
        command.execute(); // Redo is just executing again
        this.undoStack.push(command);
        this.emit('change', { canUndo: this.canUndo(), canRedo: this.canRedo() });
    }

    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }
    
    clear() {
        this.undoStack = [];
        this.redoStack = [];
        this.emit('change', { canUndo: false, canRedo: false });
    }
}

export class UpdateCommand {
    constructor(app, { id, property, newValue }) {
        this.app = app;
        this.id = id;
        this.property = property;
        this.newValue = newValue;
        
        const item = this.app.itemMap.get(id);
        if (item) {
            if (property === 'name') this.oldValue = item.name;
            else if (property === 'description') this.oldValue = item.description;
            else if (property === 'signature') this.oldValue = item.signature;
            else if (property === 'variableType') this.oldValue = item.variableType;
        }
    }

    execute() {
        if (this.oldValue === undefined) return;
        this.app._updateItem(this.id, this.property, this.newValue);
    }

    undo() {
        if (this.oldValue === undefined) return;
        this.app._updateItem(this.id, this.property, this.oldValue);
    }
}

export class AddCommand {
    constructor(app, { parentId, type, options }) {
        this.app = app;
        this.parentId = parentId;
        this.type = type;
        this.options = options;
        this.newItemId = null;
    }

    execute() {
        const newItem = this.app._addItem(this.parentId, this.type, this.options);
        if (newItem) {
            this.newItemId = newItem.id;
        }
    }

    undo() {
        if (this.newItemId) {
            this.app._removeItem(this.newItemId);
        }
    }
}

export class RemoveCommand {
    constructor(app, { id }) {
        this.app = app;
        this.id = id;
        this.removedItemData = null;
        this.parentId = null;
    }

    execute() {
        const item = this.app.itemMap.get(this.id);
        const parent = this.app.findParent(this.app.project, this.id);
        if (item && parent) {
            this.removedItemData = item.toJSON();
            this.parentId = parent.id;
            this.app._removeItem(this.id);
        }
    }

    undo() {
        if (this.removedItemData && this.parentId) {
            this.app._addRestoredItem(this.parentId, this.removedItemData);
        }
    }
}

export class MoveCommand {
    constructor(app, { childId, newParentId, x, y }) {
        this.app = app;
        this.childId = childId;
        this.newParentId = newParentId;
        this.newX = x;
        this.newY = y;
        
        const child = this.app.itemMap.get(childId);
        const oldParent = this.app.findParent(this.app.project, childId);

        if (child && oldParent) {
            this.oldParentId = oldParent.id;
            this.oldX = child.x;
            this.oldY = child.y;
        }
    }

    execute() {
        if (this.oldParentId === undefined) return;
        this.app._moveItem(this.childId, this.newParentId, this.newX, this.newY);
    }

    undo() {
        if (this.oldParentId === undefined) return;
        this.app._moveItem(this.childId, this.oldParentId, this.oldX, this.oldY);
    }
}

export class RearrangeCommand {
    constructor(app, { parentId, newPositions }) {
        this.app = app;
        this.parentId = parentId; // May not be needed, but good for context
        this.newPositions = newPositions;
        
        const childIds = newPositions.map(p => p.id);
        this.oldPositions = childIds.map(id => {
            const item = this.app.itemMap.get(id);
            return { id, x: item.x, y: item.y };
        });
    }

    _apply(positions) {
        positions.forEach(({ id, x, y }) => {
            const item = this.app.itemMap.get(id);
            if (item) {
                item.x = x;
                item.y = y;
            }
        });
        this.app.render();
    }

    execute() {
        this._apply(this.newPositions);
    }

    undo() {
        this._apply(this.oldPositions);
    }
}