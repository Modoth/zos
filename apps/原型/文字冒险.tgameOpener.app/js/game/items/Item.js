export class Item {
  constructor(id, name, isUsable = false, equipmentSlot = null, stats = {}) {
    this.id = id;
    this.name = name;
    this.isUsable = isUsable;
    this.equipmentSlot = equipmentSlot; // e.g., 'weapon', 'armor'
    this.stats = stats; // e.g., { attack: 10 }
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      isUsable: this.isUsable,
      equipmentSlot: this.equipmentSlot,
      stats: this.stats,
    };
  }

  static deserialize(data) {
    return new Item(
        data.id,
        data.name,
        data.isUsable,
        data.equipmentSlot || null,
        data.stats || {}
    );
  }
}
