if (globalThis.test) {
    import('./model.js').then(({ CalculatorModel }) => {
        console.log('--- Running Calculator Tests ---');

        const runTest = (name, testFn) => {
            try {
                testFn();
                console.log(`✅ PASS: ${name}`);
            } catch (e) {
                console.error(`❌ FAIL: ${name}`);
                console.error(e);
            }
        };

        runTest('should handle number appending', () => {
            const model = new CalculatorModel();
            model.appendNumber('1');
            model.appendNumber('2');
            console.assert(model.currentOperand === '12', 'Failed to append numbers');
            model.appendNumber('.');
            model.appendNumber('5');
            console.assert(model.currentOperand === '12.5', 'Failed to append decimal');
            model.appendNumber('.');
            console.assert(model.currentOperand === '12.5', 'Appended extra decimal point');
        });

        runTest('should perform addition', () => {
            const model = new CalculatorModel();
            model.appendNumber('5');
            model.chooseOperation('+');
            model.appendNumber('3');
            model.compute();
            console.assert(model.currentOperand === '8', 'Addition failed');
            console.assert(model.previousOperand === '', 'Previous operand not cleared');
        });

        runTest('should handle chained operations', () => {
            const model = new CalculatorModel();
            model.appendNumber('10');
            model.chooseOperation('+');
            model.appendNumber('5');
            model.chooseOperation('*');
            console.assert(model.previousOperand === '15', 'Chaining computation failed');
            model.appendNumber('2');
            model.compute();
            console.assert(model.currentOperand === '30', 'Final chained computation failed');
        });

        runTest('should handle division by zero', () => {
            const model = new CalculatorModel();
            model.appendNumber('5');
            model.chooseOperation('÷');
            model.appendNumber('0');
            model.compute();
            console.assert(model.isError === true, 'Did not set error flag');
            console.assert(model.errorMsg === 'error.divideByZero', 'Incorrect error message');
        });

        runTest('should clear the state', () => {
            const model = new CalculatorModel();
            model.appendNumber('123');
            model.chooseOperation('+');
            model.clear();
            const state = model.getState();
            console.assert(state.currentOperand === '', 'currentOperand not cleared');
            console.assert(state.previousOperand === '', 'previousOperand not cleared');
            console.assert(state.operation === undefined, 'operation not cleared');
        });

        console.log('--- Finished Calculator Tests ---');
    }).catch(err => console.error("Failed to load model for testing:", err));
}
