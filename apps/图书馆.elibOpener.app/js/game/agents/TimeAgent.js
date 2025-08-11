import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class TimeAgent extends Agent {
    constructor(character, timeSystem) {
        super(character);
        this.timeSystem = timeSystem;
    }

    getAvailableActions(engine) {
        // Pause/resume functionality has been removed.
        return [];
    }

    getDisplayProperties() {
        if (!this.timeSystem) return [];

        const totalTicks = this.timeSystem.ticks;

        // Access engine via timeSystem's engine reference
        let timeString;
        if (this.timeSystem.engine.libraryData.timeFormatter) {
            timeString = this.timeSystem.engine.libraryData.timeFormatter(totalTicks);
        } else {
            const ticksPerMinute = 1; // 1 tick = 1 minute
            const ticksPerHour = 60 * ticksPerMinute;
            const ticksPerDay = 24 * ticksPerHour;

            const day = Math.floor(totalTicks / ticksPerDay) + 1;
            const hour = Math.floor((totalTicks % ticksPerDay) / ticksPerHour);
            const minute = Math.floor((totalTicks % ticksPerHour) / ticksPerMinute);
            
            timeString = `Day ${day}, ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        }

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
