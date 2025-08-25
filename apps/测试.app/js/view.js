import { t } from './i18n.js';

export class CalculatorView {
    constructor(rootElement, viewModel) {
        this.rootElement = rootElement;
        this.viewModel = viewModel;
        this.viewModel.onStateUpdate = this.update.bind(this);
        this.init();
    }

    init() {
        this.rootElement.innerHTML = `
            <div class="calculator-display">
                <div class="previous-operand"></div>
                <div class="current-operand"></div>
            </div>
        `;
        
        const buttonLayout = [
            { text: 'AC', type: 'clear', class: 'span-two' },
            { text: 'DEL', type: 'delete' },
            { text: '÷', type: 'operator', class: 'operator' },
            { text: '1', type: 'number' },
            { text: '2', type: 'number' },
            { text: '3', type: 'number' },
            { text: '*', type: 'operator', class: 'operator' },
            { text: '4', type: 'number' },
            { text: '5', type: 'number' },
            { text: '6', type: 'number' },
            { text: '+', type: 'operator', class: 'operator' },
            { text: '7', type: 'number' },
            { text: '8', type: 'number' },
            { text: '9', type: 'number' },
            { text: '-', type: 'operator', class: 'operator' },
            { text: '.', type: 'number' },
            { text: '0', type: 'number' },
            { text: '=', type: 'equals', class: 'span-two operator' },
        ];

        buttonLayout.forEach(btnInfo => {
            const button = document.createElement('button');
            button.innerText = btnInfo.text;
            button.classList.add('calculator-button');
            if (btnInfo.class) {
                btnInfo.class.split(' ').forEach(c => button.classList.add(c));
            }
            button.addEventListener('click', () => {
                this.viewModel.handleInput(btnInfo.type, btnInfo.text);
            });
            this.rootElement.appendChild(button);
        });
        
        this.previousOperandElement = this.rootElement.querySelector('.previous-operand');
        this.currentOperandElement = this.rootElement.querySelector('.current-operand');
        
        this.update(this.viewModel.getState());
    }
    
    formatNumber(number) {
        if (number == null || number === '') return '';
        const stringNumber = number.toString();
        const integerDigits = parseFloat(stringNumber.split('.')[0]);
        const decimalDigits = stringNumber.split('.')[1];
        let integerDisplay;
        if (isNaN(integerDigits)) {
            integerDisplay = '';
        } else {
            integerDisplay = integerDigits.toLocaleString('en', { maximumFractionDigits: 0 });
        }
        if (decimalDigits != null) {
            return `${integerDisplay}.${decimalDigits}`;
        } else {
            return integerDisplay;
        }
    }

    update(state) {
        if (state.isError) {
             this.currentOperandElement.innerText = t(state.errorMsg);
             this.previousOperandElement.innerText = '';
        } else {
            this.currentOperandElement.innerText = this.formatNumber(state.currentOperand);
            if (state.operation != null) {
                this.previousOperandElement.innerText = 
                    `${this.formatNumber(state.previousOperand)} ${state.operation}`;
            } else {
                this.previousOperandElement.innerText = '';
            }
        }
    }
}
