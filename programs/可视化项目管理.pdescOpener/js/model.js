let nextId = 1;

export function updateNextId(project) {
  let maxId = 0;
  if (!project) return;

  const queue = [project];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current && current.id) {
      const idNum = parseInt(current.id.replace('id_', ''), 10);
      if (!isNaN(idNum) && idNum > maxId) {
        maxId = idNum;
      }
    }

    const children = [].concat(
      current.files || [],
      current.definitions || [],
      current.fields || [],
      current.methods || []
    );
    queue.push(...children);
  }

  nextId = maxId + 1;
}

class EventEmitter {
  constructor() { this.listeners = {}; }
  on(event, callback) {
    if (!this.listeners[event]) { this.listeners[event] = []; }
    this.listeners[event].push(callback);
  }
  emit(event, ...args) {
    if (this.listeners[event]) { this.listeners[event].forEach(callback => callback(...args)); }
  }
}

export class Entity extends EventEmitter {
  constructor({ id = `id_${nextId++}`, name = 'Unnamed', description = '', x = 10, y = 10 }) {
    super();
    this.id = id; this.name = name; this.description = description;
    this.x = x; this.y = y;
    this.isDeleted = false;
  }

  rename(newName) { this.name = newName; this.emit('change', { type: 'rename', target: this }); }

  toJSON() {
    return {
      id: this.id, name: this.name, description: this.description,
      x: this.x, y: this.y,
      _type: this.constructor.name
    };
  }
}

export class Project extends Entity {
  constructor(options = {}) {
    super({ name: 'New Project', ...options });
    this.files = options.files || [];
  }
  addFile(file, opts = {}) { if (this.files.includes(file)) return; this.files.push(file); if (!opts.silent) this.emit('change', { type: 'add', parent: this, child: file }); }
  removeFile(file, opts = {}) { const i = this.files.indexOf(file); if (i > -1) { this.files.splice(i, 1); if (!opts.silent) this.emit('change', { type: 'remove', parent: this, child: file }); return true; } return false; }
  toJSON() { return { ...super.toJSON(), files: this.files.map(f => f.toJSON()) }; }
}

export class Directory extends Entity {
  constructor(options = {}) { super({ name: 'New Directory', ...options }); this.files = options.files || []; }
  addFile(file, opts = {}) { if (this.files.includes(file)) return; this.files.push(file); if (!opts.silent) this.emit('change', { type: 'add', parent: this, child: file }); }
  removeFile(file, opts = {}) { const i = this.files.indexOf(file); if (i > -1) { this.files.splice(i, 1); if (!opts.silent) this.emit('change', { type: 'remove', parent: this, child: file }); return true; } return false; }
  toJSON() { return { ...super.toJSON(), files: this.files.map(f => f.toJSON()) }; }
}

export class File extends Entity {
  constructor(options = {}) { 
    super({ name: 'New File', ...options }); 
    this.type = options.type || 'generic'; 
    this.definitions = options.definitions || [];
    // imports not implemented yet
  }
  addDefinition(def, opts = {}) { if (this.definitions.includes(def)) return; this.definitions.push(def); if (!opts.silent) this.emit('change', { type: 'add', parent: this, child: def }); }
  removeDefinition(def, opts = {}) { const i = this.definitions.indexOf(def); if (i > -1) { this.definitions.splice(i, 1); if (!opts.silent) this.emit('change', { type: 'remove', parent: this, child: def }); return true; } return false; }
  toJSON() { return { ...super.toJSON(), type: this.type, definitions: this.definitions.map(d => d.toJSON()) }; }
}

export class Definition extends Entity { }

export class VariableDefinition extends Definition {
  constructor(options = {}) { super({ name: 'newVariable', ...options }); this.variableType = options.variableType || 'any'; }
  setType(newType) { this.variableType = newType; this.emit('change', { type: 'update', target: this }); }
  toJSON() { return { ...super.toJSON(), variableType: this.variableType }; }
}

export class FunctionDefinition extends Definition {
  constructor(options = {}) { super({ name: 'newFunction', ...options }); this.signature = options.signature || '()'; }
  setSignature(newSig) { this.signature = newSig; this.emit('change', { type: 'update', target: this }); }
  toJSON() { return { ...super.toJSON(), signature: this.signature }; }
}

export class ClassDefinition extends Definition {
  constructor(options = {}) {
    super({ name: 'NewClass', ...options });
    this.fields = options.fields || [];
    this.methods = options.methods || [];
  }
  addField(field, opts = {}) { if(this.fields.includes(field)) return; this.fields.push(field); if (!opts.silent) this.emit('change', { type: 'add', parent: this, child: field }); }
  removeField(field, opts = {}) { const i = this.fields.indexOf(field); if (i > -1) { this.fields.splice(i, 1); if (!opts.silent) this.emit('change', { type: 'remove', parent: this, child: field }); return true; } return false; }
  addMethod(method, opts = {}) { if(this.methods.includes(method)) return; this.methods.push(method); if (!opts.silent) this.emit('change', { type: 'add', parent: this, child: method }); }
  removeMethod(method, opts = {}) { const i = this.methods.indexOf(method); if (i > -1) { this.methods.splice(i, 1); if (!opts.silent) this.emit('change', { type: 'remove', parent: this, child: method }); return true; } return false; }
  toJSON() { return { ...super.toJSON(), fields: this.fields.map(f => f.toJSON()), methods: this.methods.map(m => m.toJSON()) }; }
}

const classMap = { Project, Directory, File, VariableDefinition, FunctionDefinition, ClassDefinition };

export function fromJSON(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const Ctor = classMap[data._type];
  if (!Ctor) throw new Error(`Unknown type: ${data._type}`);

  const options = { ...data };
  if (data.files) { options.files = data.files.map(f => fromJSON(f)); }
  if (data.definitions) { options.definitions = data.definitions.map(d => fromJSON(d)); }
  if (data.fields) { options.fields = data.fields.map(f => fromJSON(f)); }
  if (data.methods) { options.methods = data.methods.map(m => fromJSON(m)); }

  return new Ctor(options);
}
