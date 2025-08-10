import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class TimeAgent extends Agent {
    constructor(character, timeSystem) {
        super(character);
        this.timeSystem = timeSystem;
    }

    getAvailableActions(engine) {
        // Only the player can pause/resume time.
        if (this.character !== engine.player) {
            return [];
        }

        // Pause/Resume are meta-actions, available even when the character is 'busy'.
        if (this.timeSystem.isPaused) {
            return [{
                id: 'time.resume',
                text: t('resumeAction', 'Resume Time'),
                system: t('timeSystem', 'Time'),
                timeCost: 0,
                execute: (engine, character) => {
                    this.timeSystem.resume();
                    return t('timeResumed', 'Time has resumed.');
                }
            }];
        } else {
            return [{
                id: 'time.pause',
                text: t('pauseAction', 'Pause Time'),
                system: t('timeSystem', 'Time'),
                timeCost: 0,
                execute: (engine, character) => {
                    this.timeSystem.pause();
                    return t('timePausedMessage', 'Time is paused.');
                }
            }];
        }
    }

    getDisplayProperties() {
        if (!this.timeSystem) return [];

        const totalTicks = this.timeSystem.ticks;
        const ticksPerMinute = 1; // 1 tick = 1 minute
        const ticksPerHour = 60 * ticksPerMinute;
        const ticksPerDay = 24 * ticksPerHour;

        const day = Math.floor(totalTicks / ticksPerDay) + 1;
        const hour = Math.floor((totalTicks % ticksPerDay) / ticksPerHour);
        const minute = Math.floor((totalTicks % ticksPerHour) / ticksPerMinute);
        
        const pausedIndicator = this.timeSystem.isPaused ? ` ${t('timePaused', '(Paused)')}` : '';
        const timeString = `Day ${day}, ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}${pausedIndicator}`;
        
        return [
            {
                systemName: t('timeSystem', 'Time'),
                properties: [
                    { key: t('currentTime', 'Current Time'), value: timeString },
                    { key: t('ticks', 'Ticks'), value: totalTicks.toString() }
                ]
            }
        ];
    }

    // This agent has no actions and its state is derived from the system,
    // so serialize/deserialize are not strictly needed but good practice.
    serialize() {
        return {};
    }

    deserialize(data, context) {}
}
