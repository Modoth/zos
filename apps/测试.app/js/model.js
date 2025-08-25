export class CalculatorModel {
    constructor() {
        this.clear();
    }

    clear() {
        this.currentOperand = '';
        this.previousOperand = '';
        this.operation = undefined;
        this.isError = false;
        this.errorMsg = '';
    }

    delete() {
        if (this.isError) return;
        this.currentOperand = this.currentOperand.toString().slice(0, -1);
    }

    appendNumber(number) {
        if (this.isError) return;
        if (number === '.' && this.currentOperand.includes('.')) return;
        this.currentOperand = this.currentOperand.toString() + number.toString();
    }

    chooseOperation(operation) {
        if (this.isError) return;
        if (this.currentOperand === '') return;
        if (this.previousOperand !== '') {
            this.compute();
        }
        this.operation = operation;
        this.previousOperand = this.currentOperand;
        this.currentOperand = '';
    }

    compute() {
        if (this.isError) {
             this.clear();
             return;
        }
        let computation;
        const prev = parseFloat(this.previousOperand);
        const current = parseFloat(this.currentOperand);
        if (isNaN(prev) || isNaN(current)) return;
        
        switch (this.operation) {
            case '+':
                computation = prev + current;
                break;
            case '-':
                computation = prev - current;
                break;
            case '*':
                computation = prev * current;
                break;
            case '÷':
                if (current === 0) {
                    this.isError = true;
                    this.errorMsg = 'error.divideByZero';
                    return;
                }
                computation = prev / current;
                break;
            default:
                return;
        }
        this.currentOperand = computation.toString();
        this.operation = undefined;
        this.previousOperand = '';
    }

    getState() {
        return {
            currentOperand: this.currentOperand,
            previousOperand: this.previousOperand,
            operation: this.operation,
            isError: this.isError,
            errorMsg: this.errorMsg,
        };
    }

    setState(state) {
        if (!state) return;
        this.currentOperand = state.currentOperand || '';
        this.previousOperand = state.previousOperand || '';
        this.operation = state.operation;
        this.isError = state.isError || false;
        this.errorMsg = state.errorMsg || '';
    }
}
