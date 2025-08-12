import { GameSystem } from './GameSystem.js';
import { BuildAgent } from '../agents/BuildAgent.js';
import { t } from '../../i18n/i18n.js';

export class BuildSystem extends GameSystem {
    constructor(engine) {
        super(engine);
    }

    createAgent(character) {
        const agent = new BuildAgent(character);
        return { key: 'build', agent };
    }

    getAvailableAgentSubtypes() {
        return [
            { id: 'build', name: t('buildSystem', 'Build') }
        ];
    }
}
