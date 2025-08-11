import { t } from '../../i18n/i18n.js';

export class AsyncController {
  constructor(
    outputEl,
    actionsEl,
    showSubtitleCallback,
    updateUIAfterActionCallback,
    observeCharacterCallback,
    showBookReaderCallback,
    recalculateMinimapLayoutCallback,
    promptForTextCallback,
    promptForTableCallback,
    promptForRangeCallback, // Add this
    buttonTemplate
  ) {
    this.outputEl = outputEl;
    this.actionsEl = actionsEl;
    this.buttonTemplate = buttonTemplate;
    this.showSubtitle = showSubtitleCallback || (() => {});
    this.updateUI = updateUIAfterActionCallback || (() => {});
    this.observeCharacter = observeCharacterCallback || (() => {});
    this.showBookReader = showBookReaderCallback || (() => {});
    this.recalculateMinimapLayout = recalculateMinimapLayoutCallback || (() => {});
    this.promptForText = promptForTextCallback || (() => Promise.resolve(null));
    this.promptForTable = promptForTableCallback || (() => Promise.resolve(null));
    this.promptForRange = promptForRangeCallback || (() => Promise.resolve(null)); // Initialize here
    this.BREADCRUMB_CLICK_SYMBOL = Symbol('BREADCRUMB_CLICK');
    this.lastBreadcrumbs = null;
    this.currentMenuState = { view: 'SYSTEMS' };
    this.autopilotPath = null;
    this.isSingleMove = false;
    this.currentChoiceResolver = null;
  }

  displayMessage(html) {
    const entry = document.createElement('div');
    entry.className = 'timeline-entry';
    entry.innerHTML = html;
    this.outputEl.prepend(entry);
  }

  startAutopilot(path) {
    if (!path || path.length <= 1) return

    // Abort any pending interactive choice
    if (this.currentChoiceResolver) {
      this.currentChoiceResolver(null) // Resolve with null to end the interactive turn cleanly
      this.currentChoiceResolver = null
    }

    this.autopilotPath = path.slice(1) // remove current location
    this.isSingleMove = this.autopilotPath.length === 1

    // If it's a multi-step autopilot, clear buttons and show a cancel button.
    // If it's a single move (e.g., from minimap click), leave the buttons as they are.
    if (!this.isSingleMove) {
      this.actionsEl.innerHTML = ''
      const buttonClone = this.buttonTemplate.content.cloneNode(true)
      const button = buttonClone.querySelector('button')
      button.textContent = t('cancelAutopilot', 'Cancel Autopilot')
      button.onclick = () => this.cancelAutopilot()
      this.actionsEl.appendChild(buttonClone)
    }
  }

  cancelAutopilot() {
    if (!this.autopilotPath) return
    // Only show message and clear buttons for multi-step autopilot cancellations.
    if (!this.isSingleMove) {
      this.displayMessage(
        `<i>${t('autopilotCancelled', 'Autopilot cancelled.')}</i>`,
      )
      this.actionsEl.innerHTML = '' // Clear cancel button
    }
    this.autopilotPath = null
    this.isSingleMove = false
  }

  async takeTurn(character, engine) {
    this.updateUI();
    if (this.autopilotPath && this.autopilotPath.length > 0) {
        return this.executeAutopilotMove(character, engine);
    }
    return this.executeInteractiveTurn(character, engine);
  }

  async executeAutopilotMove(character, engine) {
      if (!this.autopilotPath || this.autopilotPath.length === 0) return;

      const nextLoc = this.autopilotPath.shift(); // Consume location from path
      const geoAgent = character.getAgent('geo');
      const moveAction = geoAgent.getAvailableActions(engine).find(a => a.id === 'geo.moveTo');
      const possibleMoves = await moveAction.parameters[0].source(engine, character);

      if (moveAction && possibleMoves.some(l => l.id === nextLoc.id)) {
          if (!this.isSingleMove) {
            this.displayMessage(`<i>${t('movingTo', 'Moving to {0}...', nextLoc.name)}</i>`);
          }

          const execResult = moveAction.execute(engine, character, { targetLocation: nextLoc });
          await this.handleExecutionResult(execResult);
          character.busyUntilTick = engine.systems.get('time').ticks + moveAction.timeCost;
          this.updateUI();

          if (this.autopilotPath.length === 0) {
              if (!this.isSingleMove) {
                  this.displayMessage(`<b>${t('arrivedAtDestination', 'Arrived at destination.')}</b>`);
              }
              this.cancelAutopilot();
          }
      } else {
          this.displayMessage(`<b>${t('pathBlocked', 'Path blocked! Autopilot cancelled.')}</b>`);
          this.autopilotPath.unshift(nextLoc); // Put it back if move failed
          this.cancelAutopilot();
      }
  }

  async executeInteractiveTurn(character, engine) {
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

      // Auto-navigate through single-child menus
      auto_navigate_loop: while (choices.length === 1) {
          const singleChoice = choices[0];
          if (singleChoice.disabled) {
              break auto_navigate_loop;
          }

          let nextState = null;

          switch (currentState.view) {
              case 'SYSTEMS':
                  if (singleChoice.data && singleChoice.data.systemName) {
                      nextState = { view: 'ACTIONS', systemName: singleChoice.data.systemName };
                  }
                  break;
              case 'ACTIONS':
                  if (singleChoice.isGroup) {
                      nextState = {
                          view: 'GROUP_ACTIONS',
                          systemName: currentState.systemName,
                          groupName: singleChoice.text
                      };
                  } else if (singleChoice.parameters && singleChoice.parameters.length > 0) {
                      nextState = {
                          view: 'PARAMETERS',
                          systemName: currentState.systemName,
                          action: singleChoice,
                          paramIndex: 0,
                          resolvedParams: {},
                          returnState: currentState
                      };
                  }
                  break;
          }
          
          if (nextState) {
              currentState = nextState;
              this.currentMenuState = nextState;
              ({ choices, breadcrumbs } = await this.getChoicesAndBreadcrumbs(currentState, availableActions, engine, character));
          } else {
              break auto_navigate_loop;
          }
      }

      if (currentState.view === 'PARAMETERS') {
          const param = currentState.action.parameters[currentState.paramIndex];
          let syntheticChoice = null;

          if (param.type === 'table') {
                const promptArgs = typeof param.promptTextArgs === 'function' 
                    ? param.promptTextArgs(engine, character, currentState.resolvedParams)
                    : (param.promptTextArgs || []);
                const promptTitle = t(param.promptTextKey, param.promptTextKey, ...promptArgs);
                
                const defaultValue = typeof param.defaultValue === 'function'
                    ? param.defaultValue(engine, character, currentState.resolvedParams)
                    : (param.defaultValue || []);

                const tableResult = await this.promptForTable(promptTitle, defaultValue);

                if (tableResult === null) {
                    this.currentMenuState = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2].state : { view: 'SYSTEMS' };
                    continue ui_loop;
                }
                syntheticChoice = { id: tableResult }; 

          } else if (param.type === 'string') {
              const promptArgs = typeof param.promptTextArgs === 'function' 
                  ? param.promptTextArgs(engine, character, currentState.resolvedParams)
                  : (param.promptTextArgs || []);

              const promptTitle = t(param.promptTextKey, param.promptTextKey, ...promptArgs);

              const defaultValue = typeof param.defaultValue === 'function'
                  ? param.defaultValue(engine, character, currentState.resolvedParams)
                  : (param.defaultValue || '');

              const textResult = await this.promptForText(promptTitle, defaultValue);

              if (textResult === null || textResult.trim() === '') {
                  this.currentMenuState = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2].state : { view: 'SYSTEMS' };
                  continue ui_loop;
              }
              syntheticChoice = { id: textResult, text: textResult };

          } else if (param.type === 'range') { // New 'range' type handling
            const promptArgs = typeof param.promptTextArgs === 'function' 
                ? param.promptTextArgs(engine, character, currentState.resolvedParams)
                : (param.promptTextArgs || []);
            const promptTitle = t(param.promptTextKey, param.promptTextKey, ...promptArgs);

            const defaultValue = typeof param.defaultValue === 'function'
                ? param.defaultValue(engine, character, currentState.resolvedParams)
                : (param.defaultValue || 0);

            const rangeResult = await this.promptForRange(
                promptTitle, 
                param.min, 
                param.max, 
                param.step, 
                defaultValue
            );

            if (rangeResult === null) {
                this.currentMenuState = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2].state : { view: 'SYSTEMS' };
                continue ui_loop;
            }
            syntheticChoice = { id: rangeResult };

          } else if (param.type === 'multiselect') {
            currentState.view = 'PARAMETER_MULTISELECT'; // Transition to the multiselect view

            if (!currentState.resolvedParams[param.name]) {
                const preselected = typeof param.defaultValue === 'function'
                    ? param.defaultValue(engine, character, currentState.resolvedParams)
                    : (param.defaultValue || []);
                currentState.resolvedParams[param.name] = preselected;
            }
            
            this.currentMenuState = currentState;
            continue ui_loop;
          }
          
          if (syntheticChoice) {
              let nextState = { ...currentState, resolvedParams: {...currentState.resolvedParams} };
              nextState.resolvedParams[param.name] = syntheticChoice;
              
              let nextParamToAsk = -1;
              for(let i = 0; i < currentState.action.parameters.length; i++) {
                  if (!nextState.resolvedParams.hasOwnProperty(currentState.action.parameters[i].name)) {
                      nextParamToAsk = i;
                      break;
                  }
              }

              if (nextParamToAsk === -1) { // All params resolved
                  const execResult = await currentState.action.execute(engine, character, nextState.resolvedParams);
                  await this.handleExecutionResult(execResult);
                  // Special handling for 'read' action to pause game ticks
                  if (currentState.action.id === 'item.use' && execResult.type === 'read') {
                      character.busyUntilTick = Infinity; // Character is busy indefinitely
                      await this.showBookReader(execResult.book); // Wait for book reader to close
                      character.busyUntilTick = engine.systems.get('time').ticks + 1; // Unbusy character, allow game to continue next tick
                      this.updateUI();
                      this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                      this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
                      break ui_loop; // End the player's turn here
                  }

                  const timeCost = currentState.action.timeCost || 0;
                  character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
                  this.updateUI();
                  this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                  if (timeCost > 0) {
                      this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
                      break ui_loop;
                  } else {
                      this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
                  }
              } else {
                  nextState.paramIndex = nextParamToAsk;
                  this.currentMenuState = nextState;
              }
              continue ui_loop;
          }
      }

      if (['PARAMETERS', 'INTERACT_ACTION_SELECT', 'GROUP_ACTIONS', 'PARAMETER_MULTISELECT'].includes(currentState.view) && choices.length === 0) {
        this.displayMessage(t('noOptionsAvailable', 'No options available.'));
        this.currentMenuState = breadcrumbs[breadcrumbs.length - 2].state;
        continue ui_loop;
      }

      const result = await this.promptChoice(choices, breadcrumbs, currentState.view === 'PARAMETER_MULTISELECT');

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
                const execResult = await chosenInteractAction.execute(engine, character, resolvedParams);
                await this.handleExecutionResult(execResult);
                // Special handling for 'read' action here as well
                if (chosenInteractAction.id === 'item.use' && execResult.type === 'read') {
                    character.busyUntilTick = Infinity;
                    await this.showBookReader(execResult.book);
                    character.busyUntilTick = engine.systems.get('time').ticks + 1;
                    this.updateUI();
                    this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                    this.currentMenuState = currentState;
                    break ui_loop;
                }

                const timeCost = chosenInteractAction.timeCost || 0;
                character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
                this.updateUI();
                this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                this.currentMenuState = currentState; // Return to same menu
                if (timeCost > 0) break ui_loop;
            }
            break;

        case 'ACTIONS':
          if (result.isGroup) {
              this.currentMenuState = {
                  view: 'GROUP_ACTIONS',
                  systemName: currentState.systemName,
                  groupName: result.text
              };
          } else {
              const chosenAction = result;
              if (!chosenAction.parameters || chosenAction.parameters.length === 0) {
                const execResult = await chosenAction.execute(engine, character, {});
                await this.handleExecutionResult(execResult);
                // Special handling for 'read' action
                if (chosenAction.id === 'item.use' && execResult.type === 'read') {
                    character.busyUntilTick = Infinity;
                    await this.showBookReader(execResult.book);
                    character.busyUntilTick = engine.systems.get('time').ticks + 1;
                    this.updateUI();
                    this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                    this.currentMenuState = { view: 'ACTIONS', systemName: currentState.systemName };
                    break ui_loop;
                }

                const timeCost = chosenAction.timeCost || 0;
                character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
                this.updateUI();
                this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                this.currentMenuState = { view: 'ACTIONS', systemName: currentState.systemName };
                if (timeCost > 0) break ui_loop;
              } else {
                this.currentMenuState = { 
                    view: 'PARAMETERS', 
                    systemName: currentState.systemName, 
                    action: chosenAction, 
                    paramIndex: 0, 
                    resolvedParams: {}, 
                    returnState: currentState 
                };
              }
          }
          break;

        case 'GROUP_ACTIONS':
            const chosenGroupAction = result;
            if (!chosenGroupAction.parameters || chosenGroupAction.parameters.length === 0) {
                const execResult = await chosenGroupAction.execute(engine, character, {});
                await this.handleExecutionResult(execResult);
                // Special handling for 'read' action
                if (chosenGroupAction.id === 'item.use' && execResult.type === 'read') {
                    character.busyUntilTick = Infinity;
                    await this.showBookReader(execResult.book);
                    character.busyUntilTick = engine.systems.get('time').ticks + 1;
                    this.updateUI();
                    this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                    this.currentMenuState = currentState;
                    break ui_loop;
                }

                const timeCost = chosenGroupAction.timeCost || 0;
                character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
                this.updateUI();
                this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                this.currentMenuState = currentState; // Return to the same group menu
                if (timeCost > 0) break ui_loop;
            } else {
                this.currentMenuState = {
                    view: 'PARAMETERS',
                    systemName: currentState.systemName,
                    action: chosenGroupAction,
                    paramIndex: 0,
                    resolvedParams: {},
                    returnState: currentState // Set return state to the group
                };
            }
            break;
          
        case 'PARAMETER_MULTISELECT': // Fallthrough is intentional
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
            const execResult = await currentState.action.execute(engine, character, nextState.resolvedParams);
            await this.handleExecutionResult(execResult);
            // Special handling for 'read' action
            if (currentState.action.id === 'item.use' && execResult.type === 'read') {
                character.busyUntilTick = Infinity;
                await this.showBookReader(execResult.book);
                character.busyUntilTick = engine.systems.get('time').ticks + 1;
                this.updateUI();
                this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));
                this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
                break ui_loop;
            }

            const timeCost = currentState.action.timeCost || 0;
            character.busyUntilTick = engine.systems.get('time').ticks + timeCost;
            this.updateUI();
            this.displayMessage(this.getOtherCharactersMessage(engine, character.getAgent('geo')));

            if (timeCost > 0) {
                this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
                break ui_loop;
            } else {
                this.currentMenuState = currentState.returnState || { view: 'ACTIONS', systemName: currentState.systemName };
            }
          } else {
            nextState.paramIndex = nextParamToAsk;
            this.currentMenuState = nextState;
          }
          break;
      }
      continue ui_loop;
    }
    this.actionsEl.querySelectorAll('.action-button').forEach(button => button.disabled = true);
    this.actionsEl.querySelectorAll('.breadcrumb-link').forEach(link => link.style.pointerEvents = 'none');
  }

  promptChoice(choices, breadcrumbs, isMultiselect = false) {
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
      this.currentChoiceResolver = resolve;
      const clickHandler = (e) => {
        e.preventDefault();
        const button = e.target.closest('.action-button');
        const crumbLink = e.target.closest('.breadcrumb-link');

        if (crumbLink) {
          const crumbIndex = parseInt(crumbLink.dataset.crumbIndex, 10);
          if (crumbIndex < breadcrumbs.length - 1) {
            if (!isMultiselect) this.actionsEl.removeEventListener('click', clickHandler);
            this.currentChoiceResolver = null;
            resolve({ symbol: this.BREADCRUMB_CLICK_SYMBOL, crumb: breadcrumbs[crumbIndex] });
          }
          return;
        }

        if (button && !button.disabled) {
          if (!isMultiselect) this.actionsEl.removeEventListener('click', clickHandler);
          this.currentChoiceResolver = null;
          const choiceIndex = parseInt(button.dataset.index, 10);
          resolve(choices[choiceIndex]);
        }
      };

      // Remove previous listener if it exists to avoid multiple triggers
      this.actionsEl.removeEventListener('click', this.lastClickHandler);
      this.actionsEl.addEventListener('click', clickHandler);
      this.lastClickHandler = clickHandler;

      if (buttonsDiv) {
        choices.forEach((choice, index) => {
            const buttonClone = this.buttonTemplate.content.cloneNode(true);
            const button = buttonClone.querySelector('button');
            button.textContent = choice.text;
            button.dataset.index = index;
            if (choice.disabled) {
                button.disabled = true;
            }
            if (choice.selected) {
                button.classList.add('selected'); // You'll need to style this class
            }
            if (choice.isDone) {
                button.classList.add('primary'); // Style for confirm button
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
              const systemActions = availableActions.filter(a => a.system === state.systemName);
              const ungroupedActions = systemActions.filter(a => !a.group);
              const groupedActions = systemActions.filter(a => a.group);
              const groups = new Map();
              groupedActions.forEach(action => {
                  if (!groups.has(action.group)) {
                      groups.set(action.group, []);
                  }
                  groups.get(action.group).push(action);
              });
              choices = ungroupedActions;
              groups.forEach((actionsInGroup, groupName) => {
                  const allDisabled = actionsInGroup.every(a => a.disabled);
                  choices.push({
                      text: groupName,
                      isGroup: true,
                      disabled: allDisabled
                  });
              });
              break;

          case 'GROUP_ACTIONS':
              breadcrumbs = [
                  { text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } },
                  { text: state.systemName, state: { view: 'ACTIONS', systemName: state.systemName } },
                  { text: state.groupName, state: state }
              ];
              choices = availableActions.filter(a => a.system === state.systemName && a.group === state.groupName);
              break;
          
          case 'PARAMETER_MULTISELECT': // Fallthrough is intentional
          case 'PARAMETERS':
              const param = state.action.parameters[state.paramIndex];
              const actionText = state.action.text.replace('...', '');
              breadcrumbs = [{ text: t('actionsTitle', 'Actions'), state: { view: 'SYSTEMS' } }];

              if (state.returnState && state.returnState.view === 'INTERACT_ACTION_SELECT') {
                  breadcrumbs.push({ text: t('interactAction', 'Interact With...'), state: { view: 'INTERACT_CHARACTER_SELECT' } });
                  breadcrumbs.push({ text: state.resolvedParams.targetCharacter.name, state: state.returnState });
              } else {
                  breadcrumbs.push({ text: state.systemName, state: { view: 'ACTIONS', systemName: state.systemName } });
                  if (state.returnState && state.returnState.view === 'GROUP_ACTIONS') {
                      breadcrumbs.push({ text: state.returnState.groupName, state: state.returnState });
                  }
              }

              breadcrumbs.push({ text: actionText, state: state });
              
              if (param.type === 'string' || param.type === 'table' || param.type === 'range') {
                  choices = [];
              } else {
                  choices = await param.source(engine, character, state.resolvedParams);
              }

              if (state.view === 'PARAMETER_MULTISELECT') {
                  const selectedIds = new Set((state.resolvedParams[param.name] || []).map(c => c.id));
                  choices.forEach(c => {
                      if(selectedIds.has(c.id)) c.selected = true;
                  });
                  choices.push({ text: t('done', 'Done'), isDone: true });
              }
              break;
      }
      return { choices, breadcrumbs };
  }

  async handleExecutionResult(execResult) {
      if (!execResult) return;
      if (typeof execResult === 'string') {
          this.displayMessage(execResult);
      } else {
          if (execResult.type === 'read') {
              if (execResult.message) {
                  this.displayMessage(execResult.message);
              }
              // The actual showBookReader call and character busy logic is now handled in takeTurn.
              // This part just displays the message.
          } else {
              if (execResult.message) {
                  this.displayMessage(execResult.message);
              }
          }
          
          if (execResult.needsLayoutRecalc) {
              this.recalculateMinimapLayout();
          }
      }
  }

  getOtherCharactersMessage(engine, geoAgent) {
      if (!geoAgent) return '';
      const others = geoAgent.getAgentsInSameLocation(engine.characters).filter(c => c.type !== 'bookshelf');
      const fixtures = geoAgent.getAgentsInSameLocation(engine.characters).filter(c => c.type === 'bookshelf');
      
      let messages = [];
      if(others.length > 0) messages.push(t('otherCharacters', 'Also here: {0}', others.map(c => c.name).join(', ')));
      if(fixtures.length > 0) messages.push(fixtures.map(f => f.name).join(', '));

      if(messages.length === 0) return t('noOneElse', 'No one else is here.');

      return messages.join('<br>');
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
