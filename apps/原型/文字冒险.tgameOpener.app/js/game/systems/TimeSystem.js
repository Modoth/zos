import { GameSystem } from './GameSystem.js';
import { TimeAgent } from '../agents/TimeAgent.js';

export class TimeSystem extends GameSystem {
    constructor(engine) {
        super(engine);
        this.ticks = 0;
        this.tickSpeed = 100; // ms per tick
        this.isPaused = false;
    }

    init() {
        this.ticks = 0;
        this.isPaused = false;
    }

    pause() {
        this.isPaused = true;
    }

    resume() {
        this.isPaused = false;
    }

    createAgent(character) {
        return new TimeAgent(character, this);
    }

    async update() {
        // Pause to control game speed
        await new Promise(resolve => setTimeout(resolve, this.tickSpeed));
        
        // UI update happens regardless of pause state, to show time changes or "Paused" status.
        if (this.engine.playerController && this.engine.playerController.updateUI) {
            this.engine.playerController.updateUI();
        }
        
        if (this.isPaused) {
            return; // Don't advance ticks if paused
        }
        
        this.ticks++;
    }
    
    serialize() {
        return {
            ticks: this.ticks,
            isPaused: this.isPaused,
        };
    }
    
    deserialize(data) {
        this.ticks = data.ticks || 0;
        this.isPaused = data.isPaused || false;
    }
}
