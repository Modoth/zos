import { Item } from '../items/Item.js';
import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';
import { Location } from '../locations/Location.js';
import { GameCharacter } from '../GameCharacter.js';

export class BuildAgent extends Agent {
    constructor(character) {
        super(character);
    }

    getAvailableActions(engine) {
        const geoAgent = this.character.getAgentBySystem('geo');
        if (!geoAgent) return [];

        const isLastLocation = engine.systems.get('geo').world.length <= 1;

        const actions = [
            {
                id: 'build.create',
                text: t('createLocationAction', 'Create New Location...'),
                system: t('buildSystem', 'Build'),
                group: t('locationGroup', 'Location'),
                timeCost: 20,
                parameters: [
                    {
                        name: 'locationName',
                        type: 'string',
                        promptTextKey: 'enterLocationName',
                        defaultValue: t('defaultNewRoomName', 'New Room')
                    }
                ],
                execute: (engine, character, params) => {
                    if (!params.locationName || !params.locationName.id) return t('creationCancelled', 'Creation cancelled.');
                    const name = params.locationName.id;
                    const geoSystem = engine.systems.get('geo');
                    const currentLoc = character.getAgentBySystem('geo').location;

                    const newLoc = new Location(
                        `custom_${name.replace(/\s+/g, '_').toLowerCase()}_${Date.now()}`,
                        name
                    );

                    geoSystem.world.push(newLoc);
                    currentLoc.addNeighbor(newLoc);
                    newLoc.addNeighbor(currentLoc);

                    return {
                        message: t('createdLocation', 'Created new location: {0}', name),
                        needsLayoutRecalc: true
                    };
                }
            },
            {
                id: 'build.rename',
                text: t('renameLocationAction', 'Rename Current Location...'),
                system: t('buildSystem', 'Build'),
                group: t('locationGroup', 'Location'),
                timeCost: 5,
                parameters: [
                    {
                        name: 'newName',
                        type: 'string',
                        promptTextKey: 'enterNewLocationName',
                        promptTextArgs: [this.character.getAgentBySystem('geo').location.name],
                        defaultValue: this.character.getAgentBySystem('geo').location.name
                    }
                ],
                execute: (engine, character, params) => {
                    if (!params.newName || !params.newName.id) return t('renameCancelled', 'Rename cancelled.');
                    const newName = params.newName.id;
                    const currentLoc = character.getAgentBySystem('geo').location;
                    const oldName = currentLoc.name;
                    currentLoc.name = newName;
                    return t('renamedLocation', 'Renamed "{0}" to "{1}".', oldName, newName);
                }
            },
            {
                id: 'build.destroy',
                text: t('destroyLocationAction', 'Destroy Current Location'),
                system: t('buildSystem', 'Build'),
                group: t('locationGroup', 'Location'),
                timeCost: 50,
                disabled: isLastLocation,
                execute: (engine, character, params) => {
                    const geoSystem = engine.systems.get('geo');
                    const locToDestroy = character.getAgentBySystem('geo').location;

                    // 1. Find a destination for stranded characters
                    let destination = locToDestroy.neighbors.length > 0 ? locToDestroy.neighbors[0] : null;
                    if (!destination) { // No direct connections, find any other location
                        destination = geoSystem.world.find(l => l.id !== locToDestroy.id);
                    }
                    if (!destination) return t('cannotDestroyLastLocation', 'Cannot destroy the last location.');

                    // 2. Move everyone out
                    const charsInLoc = engine.getCharactersInLocation(locToDestroy);
                    charsInLoc.forEach(c => {
                        c.getAgentBySystem('geo').location = destination;
                    });
                    
                    // 3. Remove connections from all neighbors
                    locToDestroy.neighbors.forEach(neighbor => {
                        neighbor.neighbors = neighbor.neighbors.filter(n => n.id !== locToDestroy.id);
                    });

                    // 4. Remove from world
                    geoSystem.world = geoSystem.world.filter(l => l.id !== locToDestroy.id);
                    
                    return {
                        message: t('destroyedLocation', 'Destroyed location: {0}', locToDestroy.name),
                        needsLayoutRecalc: true
                    };
                }
            },
            {
                id: 'build.connect',
                text: t('connectLocationAction', 'Connect To...'),
                system: t('buildSystem', 'Build'),
                group: t('locationGroup', 'Location'),
                timeCost: 10,
                parameters: [
                    {
                        name: 'targetLocation',
                        source: async (engine, character) => {
                            const geoSystem = engine.systems.get('geo');
                            const currentLoc = character.getAgentBySystem('geo').location;
                            const connectedIdSet = new Set(currentLoc.neighbors.map(n => n.id));
                            connectedIdSet.add(currentLoc.id);

                            return geoSystem.world
                                .filter(loc => !connectedIdSet.has(loc.id))
                                .map(loc => {
                                    loc.text = loc.name;
                                    return loc;
                                });
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    if (!params.targetLocation) return '';
                    const currentLoc = character.getAgentBySystem('geo').location;
                    const targetLoc = params.targetLocation;
                    
                    currentLoc.addNeighbor(targetLoc);
                    targetLoc.addNeighbor(currentLoc);

                    return {
                        message: t('connectedLocations', 'Connected {0} and {1}.', currentLoc.name, targetLoc.name),
                        needsLayoutRecalc: true
                    };
                }
            },
            {
                id: 'build.disconnect',
                text: t('disconnectLocationAction', 'Disconnect From...'),
                system: t('buildSystem', 'Build'),
                group: t('locationGroup', 'Location'),
                timeCost: 10,
                parameters: [
                    {
                        name: 'targetLocation',
                        source: async (engine, character) => {
                            const currentLoc = character.getAgentBySystem('geo').location;
                            const connected = currentLoc.neighbors || [];
                            return connected.map(loc => {
                                loc.text = loc.name;
                                return loc;
                            });
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    if (!params.targetLocation) return '';
                    const currentLoc = character.getAgentBySystem('geo').location;
                    const targetLoc = params.targetLocation;

                    currentLoc.neighbors = currentLoc.neighbors.filter(n => n.id !== targetLoc.id);
                    targetLoc.neighbors = targetLoc.neighbors.filter(n => n.id !== currentLoc.id);

                    return {
                        message: t('disconnectedLocations', 'Disconnected {0} from {1}.', currentLoc.name, targetLoc.name),
                        needsLayoutRecalc: true
                    };
                }
            },

            {
                id: 'build.addCharacter',
                text: t('addCharacterAction', 'Add Character...'),
                system: t('buildSystem', 'Build'),
                group: t('characterGroup', 'Character'),
                timeCost: 15,
                parameters: [
                    {
                        name: 'characterName',
                        type: 'string',
                        promptTextKey: 'enterCharacterName',
                        defaultValue: 'New Person'
                    },
                    {
                        name: 'agentBlueprints',
                        type: 'multiselect',
                        promptTextKey: 'selectAgentTypes',
                        source: async (engine) => {
                            const blueprints = [];
                            for (const [name, system] of engine.systems.entries()) {
                                const systemSubtypes = system.getAvailableAgentSubtypes();
                                if (systemSubtypes.length > 0) {
                                     blueprints.push({ id: name, text: name, disabled: true }); // Header
                                     systemSubtypes.forEach(bp => {
                                        blueprints.push({ id: bp.id, text: `  ${bp.name}` });
                                     });
                                }
                            }
                            return blueprints;
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    const name = params.characterName.id;
                    const blueprints = params.agentBlueprints;
                    if (!name || blueprints.length === 0) return '';

                    const newChar = new GameCharacter(`custom_${name.replace(/\s+/g, '_').toLowerCase()}_${Date.now()}`, name, 'person');
                    
                    blueprints.forEach(bp => {
                        const [systemName, subtype] = bp.id.split('.');
                        const system = engine.systems.get(systemName);
                        if (system) {
                            const result = system.createAgent(newChar, subtype);
                            if (result) {
                                newChar.addAgent(result.key, result.agent);
                            }
                        }
                    });
                    
                    // Place new char at player's location
                    const newGeoAgent = newChar.getAgentBySystem('geo');
                    if (newGeoAgent) {
                        newGeoAgent.location = character.getAgentBySystem('geo').location;
                    } else {
                         const geoResult = engine.systems.get('geo').createAgent(newChar);
                         if(geoResult) {
                            newChar.addAgent(geoResult.key, geoResult.agent);
                            geoResult.agent.location = character.getAgentBySystem('geo').location;
                         }
                    }

                    engine.characters.push(newChar);
                    
                    return { message: t('addedCharacter', 'Added character: {0}', name), needsLayoutRecalc: true };
                }
            },
            {
                id: 'build.removeCharacter',
                text: t('removeCharacterAction', 'Remove Character...'),
                system: t('buildSystem', 'Build'),
                group: t('characterGroup', 'Character'),
                timeCost: 5,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine, character) => {
                            return engine.characters
                                .filter(c => c !== character)
                                .map(c => {
                                    c.text = c.name;
                                    return c;
                                });
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    const target = params.targetCharacter;
                    if (!target) return '';
                    engine.characters = engine.characters.filter(c => c.id !== target.id);
                    return { message: t('removedCharacter', 'Removed character: {0}', target.name), needsLayoutRecalc: true };
                }
            },
            {
                id: 'build.renameCharacter',
                text: t('renameCharacterAction', 'Rename Character...'),
                system: t('buildSystem', 'Build'),
                group: t('characterGroup', 'Character'),
                timeCost: 5,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => {
                            return engine.characters.map(c => {
                                c.text = c.name;
                                return c;
                            });
                        }
                    },
                    {
                        name: 'newName',
                        type: 'string',
                        promptTextKey: 'enterNewCharacterName',
                        promptTextArgs: (engine, character, resolvedParams) => [resolvedParams.targetCharacter.name],
                        defaultValue: (engine, character, resolvedParams) => resolvedParams.targetCharacter.name
                    }
                ],
                execute: (engine, character, params) => {
                    const target = params.targetCharacter;
                    const newName = params.newName.id;
                    if (!target || !newName) return '';
                    const oldName = target.name;
                    target.name = newName;
                    return t('renamedCharacter', 'Renamed {0} to {1}.', oldName, newName);
                }
            },
            {
                id: 'build.changeCharacterAgents',
                text: t('changeAgentsAction', 'Change Character Agents...'),
                system: t('buildSystem', 'Build'),
                group: t('characterGroup', 'Character'),
                timeCost: 15,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => {
                            return engine.characters.map(c => {
                                c.text = c.name;
                                return c;
                            });
                        }
                    },
                    {
                        name: 'agentBlueprints',
                        type: 'multiselect',
                        promptTextKey: 'selectAgentTypes',
                        source: async (engine) => {
                             const blueprints = [];
                            for (const [name, system] of engine.systems.entries()) {
                                const systemSubtypes = system.getAvailableAgentSubtypes();
                                if (systemSubtypes.length > 0) {
                                    blueprints.push({ id: name, text: name, disabled: true }); // Header
                                    systemSubtypes.forEach(bp => {
                                        blueprints.push({ id: bp.id, text: `  ${bp.name}` });
                                    });
                                }
                            }
                            return blueprints;
                        },
                        defaultValue: (engine, character, resolvedParams) => {
                            const target = resolvedParams.targetCharacter;
                            if (!target) return [];
                            return [...target.agents.keys()].map(key => ({ id: key }));
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    const target = params.targetCharacter;
                    const blueprints = params.agentBlueprints;
                    if (!target) return '';
                    
                    const oldLocation = target.getAgentBySystem('geo')?.location;
                    target.agents.clear();

                    blueprints.forEach(bp => {
                        const [systemName, subtype] = bp.id.split('.');
                        const system = engine.systems.get(systemName);
                        if (system) {
                            const result = system.createAgent(target, subtype);
                            if (result) {
                                target.addAgent(result.key, result.agent);
                            }
                        }
                    });
                    
                    const newGeoAgent = target.getAgentBySystem('geo');
                    if (newGeoAgent && oldLocation) {
                        newGeoAgent.location = oldLocation;
                    } 

                    return t('changedCharacterAgents', 'Updated agents for {0}.', target.name);
                }
            },

            // Item modification actions
            {
                id: 'build.addItem',
                text: t('addItemAction', 'Add Item...'),
                system: t('buildSystem', 'Build'),
                group: t('itemGroup', 'Item'),
                timeCost: 10,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => engine.characters.filter(c => c.getAgent('item')).map(c => { c.text = c.name; return c; })
                    },
                    {
                        name: 'itemName',
                        type: 'string',
                        promptTextKey: 'enterItemNamePrompt',
                        defaultValue: 'New Item'
                    },
                    {
                        name: 'itemMeta',
                        type: 'table',
                        promptTextKey: 'enterItemMetaPrompt',
                        defaultValue: []
                    }
                ],
                execute: (engine, character, params) => {
                    const target = params.targetCharacter;
                    const name = params.itemName.id;
                    if (!target || !name) return '';
                    const tableData = params.itemMeta.id;
                    const meta = Object.fromEntries(tableData.map(item => [item.key, item.value]));
                    const itemId = `custom_${name.replace(/\s+/g, '_').toLowerCase()}_${Date.now()}`;
                    const newItem = new Item(
                        itemId,
                        name,
                        true, // isUsable
                        null, // equipmentSlot
                        {},   // stats
                        '',   // content
                        meta  // meta
                    );
                    const itemAgent = target.getAgent('item');
                    itemAgent.backpack.push(newItem);
                    itemAgent._updateCharacterProgress();

                    // Add item definition to libraryData for persistence
                    engine.libraryData.items[itemId] = { name, isUsable: true, meta };

                    return t('addedItem', 'Added {0} to {1}.', name, target.name);
                }
            },
            {
                id: 'build.removeItem',
                text: t('removeItemAction', 'Remove Item...'),
                system: t('buildSystem', 'Build'),
                group: t('itemGroup', 'Item'),
                timeCost: 5,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => engine.characters.filter(c => c.getAgent('item') && c.getAgent('item').backpack.length > 0).map(c => { c.text = c.name; return c; })
                    },
                    {
                        name: 'targetItem',
                        source: async (engine, character, resolvedParams) => {
                            const itemAgent = resolvedParams.targetCharacter.getAgent('item');
                            return itemAgent.backpack.map(i => { i.text = i.name; return i; });
                        }
                    }
                ],
                execute: (engine, character, params) => {
                    const targetChar = params.targetCharacter;
                    const targetItem = params.targetItem;
                    if (!targetChar || !targetItem) return '';
                    const itemAgent = targetChar.getAgent('item');
                    const index = itemAgent.backpack.findIndex(i => i.id === targetItem.id);
                    if (index > -1) {
                        itemAgent.backpack.splice(index, 1);
                        itemAgent._updateCharacterProgress();
                        return t('removedItem', 'Removed {0} from {1}.', targetItem.name, targetChar.name);
                    }
                    return '';
                }
            },
            {
                id: 'build.renameItem',
                text: t('renameItemAction', 'Rename Item...'),
                system: t('buildSystem', 'Build'),
                group: t('itemGroup', 'Item'),
                timeCost: 5,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => engine.characters.filter(c => c.getAgent('item') && c.getAgent('item').backpack.length > 0).map(c => { c.text = c.name; return c; })
                    },
                    {
                        name: 'targetItem',
                        source: async (engine, character, resolvedParams) => {
                            const itemAgent = resolvedParams.targetCharacter.getAgent('item');
                            return itemAgent.backpack.map(i => { i.text = i.name; return i; });
                        }
                    },
                    {
                        name: 'newName',
                        type: 'string',
                        promptTextKey: 'enterNewItemNamePrompt',
                        promptTextArgs: (e, c, rp) => [rp.targetItem.name],
                        defaultValue: (e, c, rp) => rp.targetItem.name
                    }
                ],
                execute: (engine, character, params) => {
                    const targetItem = params.targetItem;
                    const newName = params.newName.id;
                    if (!targetItem || !newName) return '';
                    const oldName = targetItem.name;
                    targetItem.name = newName;

                    if(engine.libraryData.items[targetItem.id]) {
                        engine.libraryData.items[targetItem.id].name = newName;
                    }

                    return t('renamedItem', 'Renamed {0} to {1}.', oldName, newName);
                }
            },
            {
                id: 'build.modifyItem',
                text: t('modifyItemAction', 'Modify Item...'),
                system: t('buildSystem', 'Build'),
                group: t('itemGroup', 'Item'),
                timeCost: 10,
                parameters: [
                    {
                        name: 'targetCharacter',
                        source: async (engine) => engine.characters.filter(c => c.getAgent('item') && c.getAgent('item').backpack.length > 0).map(c => { c.text = c.name; return c; })
                    },
                    {
                        name: 'targetItem',
                        source: async (engine, character, resolvedParams) => {
                            const itemAgent = resolvedParams.targetCharacter.getAgent('item');
                            return itemAgent.backpack.map(i => { i.text = i.name; return i; });
                        }
                    },
                    {
                        name: 'newMeta',
                        type: 'table',
                        promptTextKey: 'enterModifiedItemMetaPrompt',
                        promptTextArgs: (e, c, rp) => [rp.targetItem.name],
                        defaultValue: (e, c, rp) => Object.entries(rp.targetItem.meta || {}).map(([key, value]) => ({ key, value: String(value) }))
                    }
                ],
                execute: (engine, character, params) => {
                    const targetItem = params.targetItem;
                    const targetCharacter = params.targetCharacter; 
                    if (!targetItem || !targetCharacter) return '';

                    const tableData = params.newMeta.id;
                    const newMeta = {};
                    tableData.forEach(item => {
                        const numValue = Number(item.value);
                        newMeta[item.key] = isNaN(numValue) || item.value.trim() === '' ? item.value : numValue;
                    });

                    targetItem.meta = newMeta;

                    if(engine.libraryData.items[targetItem.id]) {
                        engine.libraryData.items[targetItem.id].meta = newMeta;
                    }

                    targetCharacter.getAgent('item')._updateCharacterProgress();
                    engine.systems.get('controller').playerController.updateUI();

                    return t('modifiedItem', 'Modified properties for {0}.', targetItem.name);
                }
            }
        ];

        return actions;
    }
}
