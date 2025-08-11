import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class GeoAgent extends Agent {
  constructor(character, startingLocation) {
    super(character);
    this.location = startingLocation;
  }

  getAvailableActions(engine) {
    const connected = this.location.neighbors || [];

    return [
      {
        id: 'geo.moveTo',
        text: t('goTo', 'Go To...'),
        system: t('geoSystem', 'Geography'),
        timeCost: 5, // Moving takes 5 ticks
        disabled: connected.length === 0,
        parameters: [
          {
            name: 'targetLocation',
            source: async (engine, character) => {
              return connected.map((loc) => {
                loc.text = loc.name;
                return loc;
              });
            },
          },
        ],
        execute: (engine, character, params) => {
          return this.moveTo(params.targetLocation, engine);
        },
      },
    ];
  }

  getDisplayProperties() {
    return [
      {
        systemName: t('geoSystem', 'Geography'),
        properties: [{ key: t('locationLabel', 'Location'), value: this.location.name }],
      },
    ];
  }

  moveTo(newLocation, engine) {
    if (!newLocation) return '';
    const oldLocation = this.location;
    const subjectCharacter = this.character;

    const charsInOldLoc = engine.getCharactersInLocation(oldLocation);
    charsInOldLoc.forEach((char) => {
      if (char !== subjectCharacter) {
        char.getAgent('controller')?.handleEvent({
          type: 'departure',
          subject: subjectCharacter,
          location: oldLocation,
        });
      }
    });

    this.location = newLocation;

    const charsInNewLoc = engine.getCharactersInLocation(newLocation);
    charsInNewLoc.forEach((char) => {
      if (char !== subjectCharacter) {
        char.getAgent('controller')?.handleEvent({
          type: 'arrival',
          subject: subjectCharacter,
          location: newLocation,
        });
      }
    });

    // The player controller will handle this message.
    // For AI, this result is ignored.
    return t('movedTo', 'You moved to {0}.', newLocation.name);
  }

  getAgentsInSameLocation(allCharacters) {
    return allCharacters.filter(
      (
        c) =>
        c !== this.character &&
        c.getAgent('geo')?.location.id === this.location.id
    );
  }

  serialize() {
    return {
      locationId: this.location ? this.location.id : null,
    };
  }

  deserialize(data, { world }) {
    if (data.locationId) {
        this.location = world.find((loc) => loc.id === data.locationId);
    }
  }
}
