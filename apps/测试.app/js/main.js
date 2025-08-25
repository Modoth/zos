import { CalculatorModel } from './model.js';
import { CalculatorView } from './view.js';
import { CalculatorViewModel } from './viewmodel.js';
import { t } from './i18n.js';

class App {
    constructor() {
        this.appRoot = document.getElementById('calculator-app');
        if (!this.appRoot) {
            console.error('App root element not found!');
            return;
        }

        const model = new CalculatorModel();
        this.viewModel = new CalculatorViewModel(model);
        new CalculatorView(this.appRoot, this.viewModel);

        this.registerSystemMenus();
    }

    async registerSystemMenus() {
        if (!globalThis.$window || !globalThis.$window.registerMenus) return;
        
        const menus = [
            {
                id: 'save-state',
                name: t('menu.save'),
                execute: this.saveState.bind(this),
            },
            {
                id: 'load-state',
                name: t('menu.load'),
                execute: this.loadState.bind(this),
            },
        ];
        
        await globalThis.$window.registerMenus(...menus);
    }
    
    async saveState({ boundMenu }) {
        if (!globalThis.$file || typeof globalThis.$file.write !== 'function') return;
        
        boundMenu.enabled = false;
        try {
            const state = this.viewModel.getState();
            const stateString = JSON.stringify(state);
            const data = new TextEncoder().encode(stateString);
            await globalThis.$file.write(data.buffer);
        } catch (e) {
            console.error('Failed to save state:', e);
        } finally {
            boundMenu.enabled = true;
        }
    }

    async loadState({ boundMenu }) {
        if (!globalThis.$file) return;

        boundMenu.enabled = false;
        try {
            const buffer = await globalThis.$file.read();
            const stateString = new TextDecoder().decode(buffer);
            const state = JSON.parse(stateString);
            this.viewModel.loadState(state);
        } catch (e) {
            console.error('Failed to load state:', e);
        } finally {
            boundMenu.enabled = true;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => new App());
