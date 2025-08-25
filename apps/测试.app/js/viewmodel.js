export class CalculatorViewModel {
    constructor(model) {
        this.model = model;
        this.onStateUpdate = () => {};
    }

    handleInput(type, value) {
        switch(type) {
            case 'number':
                this.model.appendNumber(value);
                break;
            case 'operator':
                this.model.chooseOperation(value);
                break;
            case 'equals':
                this.model.compute();
                break;
            case 'clear':
                this.model.clear();
                break;
            case 'delete':
                this.model.delete();
                break;
        }
        this.onStateUpdate(this.model.getState());
    }

    loadState(state) {
        this.model.setState(state);
        this.onStateUpdate(this.model.getState());
    }

    getState() {
        return this.model.getState();
    }
}
