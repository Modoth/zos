import { GameSystem } from './GameSystem.js';
import { PlayerControllerAgent } from '../agents/PlayerControllerAgent.js';
import { AIControllerAgent } from '../agents/AIControllerAgent.js';
import { StaticControllerAgent } from '../agents/StaticControllerAgent.js';
import { t } from '../../i18n/i18n.js';

export class ControllerSystem extends GameSystem {
    constructor(engine) {
        super(engine);
        this.playerController = null;
    }

    setPlayerController(controller) {
        this.playerController = controller;
    }

    getAvailableAgentSubtypes() {
        return [
            { id: 'controller.ai', name: t('aiController', 'AI Controller') },
            { id: 'controller.static', name: t('staticController', 'Static Controller') }
        ];
    }

    createAgent(character, subtype) {
        if (character === this.engine.player || subtype === 'player') {
            if (!this.playerController) {
                throw new Error("PlayerController has not been set in ControllerSystem.");
            }
            const agent = new PlayerControllerAgent(character, this.playerController);
            return { key: 'controller.player', agent };
        }

        // If subtype is provided (from the new storyData format), use it.
        // If not (from old format), use the character.type fallback.
        const effectiveSubtype = subtype || (character.type === 'bookshelf' ? 'static' : 'ai');

        let agent;
        switch(effectiveSubtype) {
            case 'static':
                agent = new StaticControllerAgent(character);
                break;
            case 'ai':
            default:
                agent = new AIControllerAgent(character);
                break;
        }
        // The key must match the subtype for correct serialization/deserialization.
        return { key: `controller.${effectiveSubtype}`, agent };
    }
}