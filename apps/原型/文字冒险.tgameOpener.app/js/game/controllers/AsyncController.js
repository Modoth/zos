import { Controller } from './Controller.js';
import { t } from '../../i18n/i18n.js';

export class AsyncController extends Controller {
  constructor(
    outputEl,
    actionsEl,
    showSubtitleCallback,
    updateUIAfterActionCallback,
    observeCharacterCallback
  ) {
    super();
    this.outputEl = outputEl;
    this.actionsEl = actionsEl;
    this.buttonTemplate = document.getElementById('action-button-template');
    this.showSubtitle = showSubtitleCallback || (() => {});
    this.updateUI = updateUIAfterActionCallback || (() => {});
    this.observeCharacter = observeCharacterCallback || (() => {});
    this.BREADCRUMB_CLICK_SYMBOL = Symbol('BREADCRUMB_CLICK');
    this.lastBreadcrumbs = null;
    this.currentMenuState = { view: 'SYSTEMS' }; // Persist menu state
  }

  displayMessage(html) {
    const entry = document.createElement('div');
    entry.className = 'timeline-entry';
    entry.innerHTML = html;
    this.outputEl.prepend(entry);
  }

  promptChoice(choices, breadcrumbs) {
    const breadcrumbsKey = JSON.stringify(breadcrumbs.map(b => b.text));
    const breadcrumbsChanged = breadcrumbsKey !== this.lastBreadcrumbs;

    if (breadcrumbsChanged) {
      this.lastBreadcrumbs = breadcrumbsKey;
      this.actionsEl.innerHTML = '';
      const groupDiv = document.createElement('div');
      groupDiv.className = 'action-group';

      const breadcrumbsDiv = document.createElement('div');
      breadcrumbsDiv.className = 'action-group-breadcrumbs';
      breadcrumbs.forEach((crumb, index) => {
        const itemSpan = document.createElement('span');
        itemSpan.className = 'breadcrumb-item';

        const link = document.createElement('a');
        link.href = '#';
        link.className = 'breadcrumb-link';
        link.textContent = crumb.text;
        link.dataset.crumbIndex = index;
        itemSpan.appendChild(link);

        if (index < breadcrumbs.length - 1) {
          const separator = document.createElement('span');
          separator.className = 'breadcrumb-separator';
          separator.textContent = ' / ';
          itemSpan.appendChild(separator);
        }
        breadcrumbsDiv.appendChild(itemSpan);
      });
      groupDiv.appendChild(breadcrumbsDiv);

      const buttonsDiv = document.createElement('div');
      buttonsDiv.className = 'action-group-buttons';
      groupDiv.appendChild(buttonsDiv);
      this.actionsEl.appendChild(groupDiv);
    }

    const buttonsDiv = this.actionsEl.querySelector('.action-group-buttons');
    if(buttonsDiv) buttonsDiv.innerHTML = '';

    return new Promise((resolve) => {
      const clickHandler = (e) => {
        e.preventDefault();
        const button = e.target.closest('.action-button');
        const crumbLink = e.target.closest('.breadcrumb-link');

        if (crumbLink) {
          const crumbIndex = parseInt(crumbLink.dataset.crumbIndex, 10);
          if (crumbIndex < breadcrumbs.length - 1) {
            this.actionsEl.removeEventListener('click', clickHandler);
            resolve({ symbol: this.BREADCRUMB_CLICK_SYMBOL, crumb: breadcrumbs[crumbIndex] });
          }
          return;
        }

        if (button && !button.disabled) {
          this.actionsEl.removeEventListener('click', clickHandler);
          const choiceIndex = parseInt(button.dataset.index, 10);
          resolve(choices[choiceIndex]);
        }
      };

      this.actionsEl.addEventListener('click', clickHandler);

      if (buttonsDiv) {
        choices.forEach((choice, index) => {
            const buttonClone = this.buttonTemplate.content.cloneNode(true);
            const button = buttonClone.querySelector('button');
            button.textContent = choice.text;
            button.dataset.index = index;
            if (choice.disabled) {
                button.disabled = true;
            }
            buttonsDiv.appendChild(buttonClone);
        });
      }
    });
  }

  async getChoicesAndBreadcrumbs(state, availableActions, engine, character) {
      let choices = [];
      let breadcrumbs = [];

      switch (state.view) {
          case 'SYSTEMS':
              breadcrumbs = [{ text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } }];
              const systems = [...new Set(availableActions.map(a => a.system))];
              choices = systems.map(systemName => {
                  const actionsInSystem = availableActions.filter(a => a.system === systemName);
                  const allDisabled = actionsInSystem.every(a => a.disabled);
                  return {
                      text: systemName,
                      data: { systemName: systemName },
                      disabled: allDisabled
                  };
              });

              const geoAgent = character.getAgent('geo');
              const othersInLocation = geoAgent ? geoAgent.getAgentsInSameLocation(engine.characters) : [];
              const hasInteractActions = availableActions.some(a => a.parameters && a.parameters.some(p => p.type === 'GameCharacter') && !a.disabled);

              if (othersInLocation.length > 0 && hasInteractActions) {
                  choices.unshift({
                      isInteract: true,
                      text: t('interactAction', 'Interact With...'),
                      disabled: false
                  });
              }
              break;

          case 'INTERACT_CHARACTER_SELECT':
              breadcrumbs = [
                  { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                  { text: t('interactAction', 'Interact With...'), state: { view: 'INTERACT_CHARACTER_SELECT' } }
              ];
              const geo = character.getAgent('geo');
              choices = (geo ? geo.getAgentsInSameLocation(engine.characters) : []).map(c => {
                  c.text = c.name;
                  return c;
              });
              break;

          case 'INTERACT_ACTION_SELECT':
              const target = state.targetCharacter;
              breadcrumbs = [
                  { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                  { text: t('interactAction', 'Interact With...'), state: { view: 'INTERACT_CHARACTER_SELECT' } },
                  { text: target.name, state: state }
              ];
              choices = availableActions.filter(action =>
                  !action.disabled &&
                  action.parameters &&
                  action.parameters.some(p => p.type === 'GameCharacter')
              );
              choices.unshift({ text: t('observeAction', 'Observe'), isObserve: true, disabled: false });
              break;

          case 'ACTIONS':
              breadcrumbs = [
                  { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                  { text: state.systemName, state: { view: 'ACTIONS', systemName: state.systemName } }
              ];
              choices = availableActions.filter(a => a.system === state.systemName);
              break;

          case 'PARAMETERS':
              const param = state.action.parameters[state.paramIndex];
               if (state.returnState) { // Came from an interaction
                  breadcrumbs = [
                      { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                      { text: t('interactAction', 'Interact With...'), state: { view: 'INTERACT_CHARACTER_SELECT' } },
                      { text: state.resolvedParams.targetCharacter.name, state: state.returnState },
                      { text: state.action.text.replace('...', ''), state: state }
                  ];
              } else { // Came from a normal action
                  breadcrumbs = [
                      { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                      { text: state.systemName, state: { view: 'ACTIONS', systemName: state.systemName } },
                      { text: state.action.text.replace('...', ''), state: state }
                  ];
              }
              choices = await param.source(engine, character, state.resolvedParams);
              break;
      }
      return { choices, breadcrumbs };
  }

  async takeTurn(character, engine) {
    this.updateUI();
    this.displayMessage(`<b>${t('yourTurn', 'Your turn.')}</b>`);
    this.lastBreadcrumbs = null; // Reset for new turn

    const geoAgent = character.getAgent('geo');
    if (geoAgent) {
      this.displayMessage(t('youAreIn', 'You are in {0}.', geoAgent.location.name));
      this.displayMessage(this.getOtherCharactersMessage(engine, geoAgent));
    }

    let state = this.currentMenuState;
    while(true) {
        const availableActions = Array.from(character.agents.values()).flatMap(agent => agent.getAvailableActions(engine));
        if (state.view === 'PARAMETERS' && state.action) {
            const freshAction = availableActions.find(a => a.id === state.action.id);
            if (!freshAction || freshAction.disabled) {
                state = state.returnState || { view: 'ACTIONS', systemName: state.systemName };
                continue;
            }
            state = { ...state, action: freshAction };
        }

        const { choices, breadcrumbs } = await this.getChoicesAndBreadcrumbs(state, availableActions, engine, character);

        let isValid = choices.length > 0 && !choices.every(c => c.disabled);
        
        if (state.view === 'INTERACT_ACTION_SELECT' && state.targetCharacter && choices.length === 0) {
            this.displayMessage(t('noOptionsAvailable', 'No options available.'));
            state = { view: 'INTERACT_CHARACTER_SELECT' };
            continue;
        }

        if (isValid) break;
        if (breadcrumbs.length <= 1) { state = { view: 'SYSTEMS' }; break; }
        state = breadcrumbs[breadcrumbs.length - 2].state;
    }
    this.currentMenuState = state;

    ui_loop: while (true) {
      let currentState = this.currentMenuState;
      const availableActions = Array.from(character.agents.values()).flatMap(agent => agent.getAvailableActions(engine));
      let { choices, breadcrumbs } = await this.getChoicesAndBreadcrumbs(currentState, availableActions, engine, character);

      if (['PARAMETERS', 'INTERACT_ACTION_SELECT'].includes(currentState.view) && choices.length === 0) {
        this.displayMessage(t('noOptionsAvailable', 'No options available.'));
        this.currentMenuState = breadcrumbs[breadcrumbs.length - 2].state;
        continue ui_loop;
      }

      const result = await this.promptChoice(choices, breadcrumbs);

      if (!result) { character.busyUntilTick = engine.systems.get('time').ticks + 1; break ui_loop; }
      if (result.symbol === this.BREADCRUMB_CLICK_SYMBOL) { this.currentMenuState = result.crumb.state; continue ui_loop; }

      switch (currentState.view) {
        case 'SYSTEMS':
            if (result.isInteract) { this.currentMenuState = { view: 'INTERACT_CHARACTER_SELECT' }; }
            else { this.currentMenuState = { view: 'ACTIONS', systemName: result.data.systemName }; }
            break;
        
        case 'INTERACT_CHARACTER_SELECT':
            this.currentMenuState = { view: 'INTERACT_ACTION_SELECT', targetCharacter: result };
            break;

        case 'INTERACT_ACTION_SELECT':
            if (result.isObserve) {
                this.observeCharacter(currentState.targetCharacter);
                this.currentMenuState = currentState; // Stay in the same menu
                continue ui_loop;
            }

            const chosenInteractAction = result;
            const targetCharacter = currentState.targetCharacter;
            const charParam = chosenInteractAction.parameters.find(p => p.type === 'GameCharacter');
            const resolvedParams = { [charParam.name]: targetCharacter };

            if (chosenInteractAction.parameters.length > 1) {
                 let firstParamToAsk = -1;
                for (let i = 0; i < chosenInteractAction.parameters.length; i++) {
                    if (!resolvedParams.hasOwnProperty(chosenInteractAction.parameters[i].name)) {
                        firstParamToAsk = i;
                        break;
                    }
                }
                this.currentMenuState = {
                    view: 'PARAMETERS',
                    systemName: chosenInteractAction.system,
                    action: chosenInteractAction,
                    paramIndex: firstParamToAsk,
                    resolvedParams: resolvedParams,
                    returnState: currentState
                };
            } else {
                const execResult = chosenInteractAction.execute(engine, character, resolvedParams);
                if(execResult) this.displayMessage(execResult);
                const timeCost = chosenInteractAction.timeCost || 0;
                character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
                this.updateUI();
                this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                this.currentMenuState = currentState; // Return to same menu
                if (timeCost > 0) break ui_loop;
            }
            break;

        case 'ACTIONS':
          const chosenAction = result;
          if (!chosenAction.parameters || chosenAction.parameters.length === 0) {
            const execResult = chosenAction.execute(engine, character, {});
            if (execResult) this.displayMessage(execResult);

            if (character.isContinuouslyBusy()) {
                this.updateUI();
                break ui_loop;
            }

            const timeCost = chosenAction.timeCost || 0;
            character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
            this.updateUI();
            this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
            this.currentMenuState = { view: 'ACTIONS', systemName: currentState.systemName };
            if (timeCost > 0) break ui_loop;
          } else {
            this.currentMenuState = { view: 'PARAMETERS', systemName: currentState.systemName, action: chosenAction, paramIndex: 0, resolvedParams: {} };
          }
          break;

        case 'PARAMETERS':
          let nextState = { ...currentState, resolvedParams: {...currentState.resolvedParams} };
          nextState.resolvedParams[currentState.action.parameters[currentState.paramIndex].name] = result;
          
          let nextParamToAsk = -1;
          for(let i = 0; i < currentState.action.parameters.length; i++) {
              if (!nextState.resolvedParams.hasOwnProperty(currentState.action.parameters[i].name)) {
                  nextParamToAsk = i;
                  break;
              }
          }

          if (nextParamToAsk === -1) { // All params resolved
            const execResult = currentState.action.execute(engine, character, nextState.resolvedParams);
            if (execResult) this.displayMessage(execResult);

            const timeCost = currentState.action.timeCost || 0;
            character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
            this.updateUI();
            this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));

            if (timeCost > 0) {
                // Action took time. End the turn.
                // Decide where to return for the next turn.
                if (currentState.returnState) {
                    // It was an interaction. Return to the action selection for that character.
                    this.currentMenuState = currentState.returnState;
                } else {
                    // It was a normal action. Stay in the same parameter menu, but reset.
                    this.currentMenuState = { ...currentState, paramIndex: 0, resolvedParams: {} };
                }
                break ui_loop;
            } else {
                // Instant action. Return to the parent menu and continue the UI loop.
                this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
            }
          } else {
            nextState.paramIndex = nextParamToAsk;
            this.currentMenuState = nextState;
          }
          break;
      }
    }
    this.actionsEl.querySelectorAll('.action-button').forEach(button => button.disabled = true);
    this.actionsEl.querySelectorAll('.breadcrumb-link').forEach(link => link.style.pointerEvents = 'none');
  }

  getOtherCharactersMessage(engine, geoAgent) {
      if (!geoAgent) return '';
      const others = geoAgent.getAgentsInSameLocation(engine.characters);
      return others.length > 0 ? t('otherCharacters', 'Also here: {0}', others.map(c => c.name).join(', ')) : t('noOneElse', 'No one else is here.');
  }

  handleEvent(event) {
    let message;
    switch (event.type) {
      case 'arrival':
        message = `<i>${t('characterArrived', '{0} arrived.', event.subject.name)}</i>`;
        break;
      case 'departure':
        message = `<i>${t('characterLeft', '{0} left.', event.subject.name)}</i>`;
        break;
    }

    if (message) {
      this.displayMessage(message);
      this.showSubtitle(message);
      this.updateUI();
    }
  }
}
