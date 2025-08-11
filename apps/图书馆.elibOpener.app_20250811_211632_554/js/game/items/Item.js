export class Item {
  constructor(id, name, isUsable = false, equipmentSlot = null, stats = {}, content = '', meta = {}) {
    this.id = id;
    this.name = name;
    this.isUsable = isUsable;
    this.equipmentSlot = equipmentSlot; // e.g., 'weapon', 'armor'
    this.stats = stats; // e.g., { attack: 10 }
    this.content = content;
    this.meta = meta; // e.g., { url: '...' }
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      isUsable: this.isUsable,
      equipmentSlot: this.equipmentSlot,
      stats: this.stats,
      content: this.content,
      meta: this.meta,
    };
  }

  static deserialize(data) {
    return new Item(
        data.id,
        data.name,
        data.isUsable,
        data.equipmentSlot || null,
        data.stats || {},
        data.content || '',
        data.meta || {}
    );
  }
}
