import { Agent } from './Agent.js';
import { t } from '../../i18n/i18n.js';

export class TimeAgent extends Agent {
    constructor(character, timeSystem, timeConfig) {
        super(character);
        this.timeSystem = timeSystem;
        this.timeConfig = timeConfig || {};
    }

    getAvailableActions(engine) {
        // Pause/resume functionality has been removed.
        return [];
    }

    getDisplayProperties() {
        if (!this.timeSystem) return [];

        const totalTicks = this.timeSystem.ticks;
        let timeString;

        if (this.timeConfig && this.timeConfig.format === 'cangjingge_lunar') {
            const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
            const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
            const SHICHEN = ['子时', '丑时', '寅时', '卯时', '辰时', '巳时', '午时', '未时', '申时', '酉时', '戌时', '亥时'];

            // 1 day = 1440 ticks (minutes). 1 shichen = 120 minutes.
            const ticksPerShichen = 120; 
            const ticksPerDay = 12 * ticksPerShichen; // 12 shichen in a day

            const day = Math.floor(totalTicks / ticksPerDay);
            const shichenIndex = Math.floor((totalTicks % ticksPerDay) / ticksPerShichen);
            
            // This is a simplified "Ganzhi" for the day number.
            const ganzhiDay = `${GAN[day % 10]}${ZHI[day % 12]}日`;
            const shichen = SHICHEN[shichenIndex];

            timeString = `${ganzhiDay} ${shichen}`;
        } else {
            // Default formatter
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
