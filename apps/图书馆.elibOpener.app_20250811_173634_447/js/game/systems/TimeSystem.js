import { GameSystem } from './GameSystem.js';
import { TimeAgent } from '../agents/TimeAgent.js';
import { t } from '../../i18n/i18n.js';

export class TimeSystem extends GameSystem {
    constructor(engine) {
        super(engine);
        this.ticks = 0;
        this.tickSpeed = 100; // ms per tick
    }

    init() {
        this.ticks = 0;
    }

    createAgent(character) {
        const timeConfig = this.engine.libraryData.time;
        const agent = new TimeAgent(character, this, timeConfig);
        return { key: 'time', agent };
    }

    getAvailableAgentSubtypes() {
        return [
            { id: 'time', name: t('timeSystem', 'Time') }
        ];
    }

    async update() {
        // Pause to control game speed
        await new Promise(resolve => setTimeout(resolve, this.tickSpeed));
        
        // UI update happens every tick
        if (this.engine.playerController && this.engine.playerController.updateUI) {
            this.engine.playerController.updateUI();
        }
        
        this.ticks++;
    }
    
    serialize() {
        return {
            ticks: this.ticks,
        };
    }
    
    deserialize(data) {
        this.ticks = data.ticks || 0;
    }
}
