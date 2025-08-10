import { i18n } from './i18n.js';
import { Project, Directory, File, ClassDefinition, FunctionDefinition, VariableDefinition, Definition } from './model.js';

export class View {
  constructor() {
    this.navToolbar = document.getElementById('nav-toolbar');
    this.navTree = document.getElementById('nav-tree');
    this.visualContent = document.getElementById('visual-content');
    this.propContent = document.getElementById('prop-content');
    
    this.transformLayer = document.createElement('div');
    this.transformLayer.id = 'canvas-transform-layer';
    this.visualContent.appendChild(this.transformLayer);

    this.panX = 0;
    this.panY = 0;
    this.zoom = 1;
    this.isPanning = false;
    this.didPan = false;
    this.isSelecting = false;
    this.selectionBox = null;
    this.selectStart = { x: 0, y: 0 };
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    const resetButton = document.createElement('button');
    resetButton.id = 'reset-zoom-btn';
    resetButton.title = 'Reset View';
    resetButton.innerHTML = '⛶';
    this.visualContent.appendChild(resetButton);

    this.handlers = {};
    this.dragState = {};
    this.foldedItems = new Set();
    this.layoutUpdates = [];
    this.contextMenu = null;

    this.undoBtn = null;
    this.redoBtn = null;

    this.bindDelegatedEvents();
    this.translateUI();
    this._applyTransform();
  }

  _applyTransform() {
    this.transformLayer.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
  }

  on(event, handler) { this.handlers[event] = handler; }
  emit(event, ...args) { if (this.handlers[event]) { this.handlers[event](...args); } }

  translateUI() {
    document.title = i18n.t('visualEditor');
  }

  _closeContextMenu = () => {
    if (this.contextMenu) {
        this.contextMenu.remove();
        this.contextMenu = null;
    }
  }

  _createContextMenu(item, x, y, source, contextData = {}) {
    this._closeContextMenu();

    const menu = document.createElement('div');
    menu.id = 'context-menu';
    this.contextMenu = menu;

    let menuContent = '';

    const canAddDir = item instanceof Project || item instanceof Directory;
    const canAddFile = item instanceof Project || item instanceof Directory;
    const canAddDef = item instanceof File;
    const canAddField = item instanceof ClassDefinition;
    const canAddMethod = item instanceof ClassDefinition;

    let addMenuContent = '';
    if (canAddDir) { addMenuContent += `<button data-action="add" data-type="Directory">${i18n.t('addDirectory')}</button>`; }
    if (canAddFile) { addMenuContent += `<button data-action="add" data-type="File">${i18n.t('addFile')}</button>`; }
    if (canAddDef) {
        addMenuContent += `<button data-action="add" data-type="ClassDefinition">${i18n.t('addClass')}</button>`;
        addMenuContent += `<button data-action="add" data-type="FunctionDefinition">${i18n.t('addFunction')}</button>`;
        addMenuContent += `<button data-action="add" data-type="VariableDefinition">${i18n.t('addVariable')}</button>`;
    }
    if (canAddField) { addMenuContent += `<button data-action="add" data-type="field">${i18n.t('addField')}</button>`; }
    if (canAddMethod) { addMenuContent += `<button data-action="add" data-type="method">${i18n.t('addMethod')}</button>`; }

    if (source === 'class-member') {
        menuContent = `<button data-action="remove">${i18n.t('remove')}</button>`;
    } else if (source === 'visual-content') {
        menuContent = addMenuContent;
        const canRearrange = item instanceof Project || item instanceof Directory || item instanceof File;
        const hasChildren = item.files?.length > 0 || item.definitions?.length > 0;
        if (canRearrange && hasChildren) {
            if (menuContent) menuContent += '<hr>';
            menuContent += `<button data-action="rearrange">${i18n.t('rearrange')}</button>`;
        }
    } else { // 'visual' or 'nav'
        menuContent = addMenuContent;
        
        const canRename = source === 'nav';
        const canRemove = !(item instanceof Project);

        if (addMenuContent && (canRename || canRemove)) {
            menuContent += '<hr>';
        }

        if (canRename) {
            menuContent += `<button data-action="rename">${i18n.t('rename')}</button>`;
        }
        if (canRemove) {
            menuContent += `<button data-action="remove">${i18n.t('remove')}</button>`;
        }
    }
    
    if (!menuContent) return;

    menu.innerHTML = menuContent;

    menu.addEventListener('click', e => {
        e.stopPropagation();
        const button = e.target.closest('button');
        if (!button) return;

        const action = button.dataset.action;
        const type = button.dataset.type;

        if (action === 'rename') {
            const navItem = this.navTree.querySelector(`.nav-item[data-id="${item.id}"]`);
            if (navItem) {
              const nameSpan = navItem.querySelector('.nav-item-name');
              nameSpan.contentEditable = 'true';
              nameSpan.focus();
              document.execCommand('selectAll', false, null);
            }
        } else if (action === 'add') {
            const payload = { id: item.id, type };
            if (contextData.x !== undefined) payload.x = contextData.x;
            if (contextData.y !== undefined) payload.y = contextData.y;
            this.emit('add', payload);
        } else if (action === 'rearrange') {
            const parentId = item.id;
            const parentEl = this.transformLayer.querySelector(`.visual-box[data-id="${parentId}"] .visual-box-content`);
            if (!parentEl) return;

            const children = Array.from(parentEl.children).filter(el => el.classList.contains('visual-box'));
            if (children.length === 0) return;

            const PADDING = 8;
            const GAP = 8;
            let currentX = PADDING;
            let currentY = PADDING;
            let rowMaxHeight = 0;
            const parentWidth = parentEl.clientWidth; 
            
            const newPositions = [];

            children.sort((a, b) => {
              const itemA = this.itemMap.get(a.dataset.id);
              const itemB = this.itemMap.get(b.dataset.id);
              if (itemA.y !== itemB.y) return itemA.y - itemB.y;
              return itemA.x - itemB.x;
            }).forEach(child => {
              const childWidth = child.offsetWidth;
              const childHeight = child.offsetHeight;

              if (currentX > PADDING && (currentX + childWidth) > parentWidth) {
                currentX = PADDING;
                currentY += rowMaxHeight + GAP;
                rowMaxHeight = 0;
              }

              newPositions.push({ id: child.dataset.id, x: currentX, y: currentY });
              
              currentX += childWidth + GAP;
              rowMaxHeight = Math.max(rowMaxHeight, childHeight);
            });
            
            this.emit('rearrange', { parentId, positions: newPositions });
        } else if (action === 'remove') {
            this.emit('remove', { id: item.id });
        }

        this._closeContextMenu();
    });

    document.body.appendChild(menu);
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    setTimeout(() => {
        window.addEventListener('click', this._closeContextMenu, { once: true });
    }, 0);
  }

  bindDelegatedEvents() {
    this.visualContent.addEventListener('mousedown', e => {
      const isInteractive = e.target.closest('[draggable="true"], input, textarea, button, [contenteditable="true"]');

      if (e.button === 0 && !isInteractive) {
        if (e.metaKey || e.ctrlKey) {
          // Marquee Selection with Meta + Left Drag
          e.preventDefault();
          this.isSelecting = true;
          this.selectStart.x = e.clientX;
          this.selectStart.y = e.clientY;

          this.selectionBox = document.createElement('div');
          this.selectionBox.id = 'selection-box';
          this.visualContent.appendChild(this.selectionBox);

          const rect = this.visualContent.getBoundingClientRect();
          const x = this.selectStart.x - rect.left;
          const y = this.selectStart.y - rect.top;

          this.selectionBox.style.left = `${x}px`;
          this.selectionBox.style.top = `${y}px`;
          this.selectionBox.style.width = '0px';
          this.selectionBox.style.height = '0px';
        } else {
          // Start Pan with Left Drag
          e.preventDefault();
          this.isPanning = true;
          this.didPan = false;
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
        }
      }
    });

    window.addEventListener('mousemove', e => {
      if (this.isPanning) {
        e.preventDefault();
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        
        if (!this.didPan && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
          this.didPan = true;
          this.visualContent.style.cursor = 'grabbing';
          this._closeContextMenu();
        }

        if (this.didPan) {
          this.panX += dx;
          this.panY += dy;
          this.lastMouseX = e.clientX;
          this.lastMouseY = e.clientY;
          this._applyTransform();
        }
      } else if (this.isSelecting) {
        e.preventDefault();
        const rect = this.visualContent.getBoundingClientRect();
        const currentX = e.clientX;
        const currentY = e.clientY;

        const x = Math.min(this.selectStart.x, currentX) - rect.left;
        const y = Math.min(this.selectStart.y, currentY) - rect.top;
        const width = Math.abs(this.selectStart.x - currentX);
        const height = Math.abs(this.selectStart.y - currentY);
        
        if (this.selectionBox) {
          this.selectionBox.style.left = `${x}px`;
          this.selectionBox.style.top = `${y}px`;
          this.selectionBox.style.width = `${width}px`;
          this.selectionBox.style.height = `${height}px`;
        }
      }
    });

    window.addEventListener('mouseup', e => {
      if (this.isPanning && e.button === 0) {
        this.isPanning = false;
        this.visualContent.style.cursor = 'default';
      }

      if (this.isSelecting && e.button === 0) {
        this.isSelecting = false;
        if (!this.selectionBox) return;

        const selectionRect = this.selectionBox.getBoundingClientRect();
        this.selectionBox.remove();
        this.selectionBox = null;
        
        if (selectionRect.width < 5 && selectionRect.height < 5) {
            return;
        }

        const selectedIds = [];
        const items = this.transformLayer.querySelectorAll('.visual-box:not(.dragging)');
        items.forEach(itemEl => {
          if(itemEl.dataset.id === this.project.id) return;

          const itemRect = itemEl.getBoundingClientRect();
          if (
            selectionRect.left < itemRect.right &&
            selectionRect.right > itemRect.left &&
            selectionRect.top < itemRect.bottom &&
            selectionRect.bottom > itemRect.top
          ) {
            selectedIds.push(itemEl.dataset.id);
          }
        });
        
        this.emit('select', { ids: selectedIds, metaKey: true, isRangeSelect: true });
      }
    });

    this.visualContent.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = this.visualContent.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const zoomFactor = 1.1;
      const oldZoom = this.zoom;
      
      if (e.deltaY < 0) { this.zoom *= zoomFactor; } 
      else { this.zoom /= zoomFactor; }
      this.zoom = Math.max(0.2, Math.min(this.zoom, 2.5));

      this.panX = mouseX - (mouseX - this.panX) * (this.zoom / oldZoom);
      this.panY = mouseY - (mouseY - this.panY) * (this.zoom / oldZoom);
      this._applyTransform();
    });

    document.getElementById('reset-zoom-btn').addEventListener('click', () => {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
      this._applyTransform();
    });

    this.visualContent.addEventListener('click', e => {
        if (this.didPan) return;

        const actionBtn = e.target.closest('.action-btn');
        if (actionBtn) {
            e.stopPropagation();
            const box = actionBtn.closest('.visual-box');
            const id = box?.dataset.id || actionBtn.closest('tr[data-id]')?.dataset.id;
            const action = actionBtn.dataset.action;

            if (action === 'toggle-fold' && id) {
                if (this.foldedItems.has(id)) { this.foldedItems.delete(id); } 
                else { this.foldedItems.add(id); }
                this.renderVisual(this.project);
                return;
            }
        } else {
            const row = e.target.closest('tr[data-id]');
            if (row) {
                this.emit('select', { ids: [row.dataset.id], metaKey: e.metaKey || e.ctrlKey });
            } else {
                const target = e.target.closest('.visual-box');
                if (target) { 
                  this.emit('select', { ids: [target.dataset.id], metaKey: e.metaKey || e.ctrlKey }); 
                } else {
                  if (!(e.metaKey || e.ctrlKey)) {
                    this.emit('select', { ids: [], metaKey: false });
                  }
                }
            }
        }
    });
    
    this.visualContent.addEventListener('contextmenu', e => {
        e.preventDefault();

        this._closeContextMenu();
        if (e.target.closest('input, textarea, button, [contenteditable]')) return;
        
        const header = e.target.closest('.visual-box-header');
        const dragHandle = e.target.closest('.drag-handle');
        const contentArea = e.target.closest('.visual-box-content');

        if (header) {
            const box = header.closest('.visual-box');
            if (!box) return;
            const id = box.dataset.id;
            const item = this.itemMap.get(id);
            if (!item) return;
            this._createContextMenu(item, e.clientX, e.clientY, 'visual');
        } else if (dragHandle) {
            const row = dragHandle.closest('tr[data-id]');
            if (!row) return;
            const id = row.dataset.id;
            const item = this.itemMap.get(id);
            if (!item) return;
            this._createContextMenu(item, e.clientX, e.clientY, 'class-member');
        } else if (contentArea && e.target === contentArea) {
            const box = contentArea.closest('.visual-box');
            if (!box) return;
            const id = box.dataset.id;
            const item = this.itemMap.get(id);
            if (!item) return;
            
            const panelRect = this.visualContent.getBoundingClientRect();
            const contentRect = contentArea.getBoundingClientRect();
            const canvasClickX = (e.clientX - panelRect.left - this.panX) / this.zoom;
            const canvasClickY = (e.clientY - panelRect.top - this.panY) / this.zoom;
            const contentCanvasX = (contentRect.left - panelRect.left - this.panX) / this.zoom;
            const contentCanvasY = (contentRect.top - panelRect.top - this.panY) / this.zoom;
            
            const relativeX = canvasClickX - contentCanvasX;
            const relativeY = canvasClickY - contentCanvasY;

            this._createContextMenu(item, e.clientX, e.clientY, 'visual-content', { x: relativeX, y: relativeY });
        }
    });

    this.navTree.addEventListener('click', e => {
        const target = e.target.closest('.nav-item');
        if (target && !target.querySelector('[contenteditable="true"]')) {
          this.emit('select', { ids: [target.dataset.id], metaKey: e.metaKey || e.ctrlKey });
        }
    });

    this.navTree.addEventListener('dblclick', e => {
      const nameSpan = e.target.closest('.nav-item-name');
      if (nameSpan && !nameSpan.isContentEditable) {
        e.stopPropagation();
        nameSpan.contentEditable = 'true';
        nameSpan.focus();
        document.execCommand('selectAll', false, null);
      }
    });

    this.navTree.addEventListener('contextmenu', e => {
      e.preventDefault();
      this._closeContextMenu();
      const target = e.target.closest('[data-id]');
      if (!target) return;
      const id = target.dataset.id;
      const item = this.itemMap.get(id);
      if (!item) return;
      this._createContextMenu(item, e.clientX, e.clientY, 'nav');
    });

    this.navTree.addEventListener('blur', e => {
        const nameSpan = e.target.closest('.nav-item-name');
        if (nameSpan && nameSpan.isContentEditable) {
            nameSpan.contentEditable = 'false';
            const id = nameSpan.closest('.nav-item').dataset.id;
            this.emit('rename', { id, name: nameSpan.textContent.trim() });
        }
    }, true);

    this.navTree.addEventListener('keydown', e => {
        const nameSpan = e.target.closest('.nav-item-name');
        if (nameSpan && nameSpan.isContentEditable && e.key === 'Enter') {
            e.preventDefault();
            nameSpan.blur();
        }
    });

    this.navTree.addEventListener('dragstart', e => {
      const navItem = e.target.closest('.nav-item');
      if (navItem) {
          const id = navItem.dataset.id;
          this.dragState = { draggedId: id, type: 'nav' };
          e.dataTransfer.setData('text/plain', id);
          e.dataTransfer.effectAllowed = 'move';
          setTimeout(() => navItem.classList.add('dragging'), 0);
      }
    });

    this.navTree.addEventListener('dragover', e => {
      e.preventDefault();
      this.navTree.querySelectorAll('.nav-drag-over').forEach(el => el.classList.remove('nav-drag-over'));
      const targetEl = e.target.closest('.nav-item');
      if (!targetEl || !this.dragState.draggedId) return;

      const draggedItem = this.itemMap.get(this.dragState.draggedId);
      const targetItem = this.itemMap.get(targetEl.dataset.id);
      if (!draggedItem || !targetItem || draggedItem.id === targetItem.id) return;
      
      let isValid = false;
      if ((targetItem instanceof Project || targetItem instanceof Directory) && (draggedItem instanceof File || draggedItem instanceof Directory)) isValid = true;
      if (targetItem instanceof File && draggedItem instanceof Definition) isValid = true;
      if (targetItem instanceof ClassDefinition && (draggedItem instanceof VariableDefinition || draggedItem instanceof FunctionDefinition)) isValid = true;

      if(isValid) {
          targetEl.classList.add('nav-drag-over');
      }
    });

    this.navTree.addEventListener('dragleave', e => {
      e.target.closest('.nav-item')?.classList.remove('nav-drag-over');
    });

    this.navTree.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      this.navTree.querySelectorAll('.nav-drag-over').forEach(el => el.classList.remove('nav-drag-over'));
      const childId = e.dataTransfer.getData('text/plain');
      const dropTarget = e.target.closest('.nav-item');
      if (!childId || !dropTarget) return;
      const newParentId = dropTarget.dataset.id;
      this.emit('moveItem', { childId, newParentId });
    });

    this.navTree.addEventListener('dragend', () => {
      this.navTree.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
      if (this.dragState.type === 'nav') this.dragState = {};
    });
    
    this.navToolbar.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      const action = button.dataset.action;

      if (action === 'add' && this.project) {
          let parentId = this.project.id;
          if (this.selectedIds && this.selectedIds.size > 0) {
              const lastSelectedId = Array.from(this.selectedIds).pop();
              let contextItem = this.itemMap.get(lastSelectedId);
              while (contextItem) {
                  if (contextItem instanceof Project || contextItem instanceof Directory) {
                      parentId = contextItem.id;
                      break;
                  }
                  const parentOfContextId = this.findParentId(contextItem.id);
                  contextItem = this.itemMap.get(parentOfContextId);
              }
          }
          this.emit('add', { id: parentId, type: button.dataset.type });
      } else if (action === 'undo') {
        this.emit('undo');
      } else if (action === 'redo') {
        this.emit('redo');
      }
    });

    this.propContent.addEventListener('change', e => {
        const target = e.target.closest('[data-id][data-property]');
        if (target) { this.emit('update', { id: target.dataset.id, property: target.dataset.property, value: target.value }); }
    });

    this.visualContent.addEventListener('dblclick', e => {
        const nameSpan = e.target.closest('.visual-box-name');
        if (nameSpan) {
            e.stopPropagation();
            nameSpan.contentEditable = 'true';
            nameSpan.focus();
            document.execCommand('selectAll', false, null);
        }
    });

    this.visualContent.addEventListener('blur', e => {
        const nameSpan = e.target.closest('.visual-box-name');
        if (nameSpan && nameSpan.isContentEditable) {
            nameSpan.contentEditable = 'false';
            const id = nameSpan.closest('.visual-box').dataset.id;
            this.emit('rename', { id, name: nameSpan.textContent.trim() });
        }
    }, true);

    this.visualContent.addEventListener('keydown', e => {
        const nameSpan = e.target.closest('.visual-box-name');
        if (nameSpan && nameSpan.isContentEditable && e.key === 'Enter') { e.preventDefault(); nameSpan.blur(); }
    });

    this.visualContent.addEventListener('change', e => {
        const input = e.target.closest('input[data-property]');
        if (input) { this.emit('update', { id: input.dataset.id, property: input.dataset.property, value: input.value }); }
    });

    this.visualContent.addEventListener('dragstart', e => {
        const header = e.target.closest('.visual-box-header');
        const row = e.target.closest('tr[data-id]');

        if (header) {
            const box = header.closest('.visual-box');
            if (!box) return;
            const id = box.dataset.id;
            const panelRect = this.visualContent.getBoundingClientRect();
            
            const mouseCanvasX = (e.clientX - panelRect.left - this.panX) / this.zoom;
            const mouseCanvasY = (e.clientY - panelRect.top - this.panY) / this.zoom;
            
            const boxRect = box.getBoundingClientRect();
            const boxCanvasX = (boxRect.left - panelRect.left - this.panX) / this.zoom;
            const boxCanvasY = (boxRect.top - panelRect.top - this.panY) / this.zoom;

            this.dragState = { 
                draggedId: id,
                type: 'box', 
                offsetX: mouseCanvasX - boxCanvasX, 
                offsetY: mouseCanvasY - boxCanvasY 
            };
            e.dataTransfer.setData('text/plain', id);
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => box.classList.add('dragging'), 0);
        } else if (row) {
            this.dragState = { draggedId: row.dataset.id, type: 'row', offsetX: e.offsetX, offsetY: e.offsetY };
            e.dataTransfer.setData('text/plain', row.dataset.id);
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => row.classList.add('dragging'), 0);
        }
    });

    this.visualContent.addEventListener('dragover', e => {
        e.preventDefault();
        const targetBox = e.target.closest('.visual-box:not(.dragging)');
        this.visualContent.querySelectorAll('.drag-over-valid').forEach(el => el.classList.remove('drag-over-valid'));
        if (targetBox && this.dragState.draggedId) { 
            const item = this.itemMap.get(targetBox.dataset.id);
            const draggedItem = this.itemMap.get(this.dragState.draggedId);
            if (item && draggedItem) {
                let isValid = false;
                if ((item instanceof Directory || item instanceof Project) && (draggedItem instanceof File || draggedItem instanceof Directory)) isValid = true;
                else if (item instanceof File && draggedItem instanceof Definition) isValid = true;
                else if (item instanceof ClassDefinition && (draggedItem instanceof VariableDefinition || draggedItem instanceof FunctionDefinition)) isValid = true;
                if (isValid) {
                    targetBox.classList.add('drag-over-valid');
                }
            }
        }
    });

    this.visualContent.addEventListener('dragleave', e => {
        const targetBox = e.target.closest('.visual-box');
        if (targetBox) targetBox.classList.remove('drag-over-valid');
    });

    this.visualContent.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation();
        this.visualContent.querySelectorAll('.drag-over-valid').forEach(el => el.classList.remove('drag-over-valid'));
        const childId = e.dataTransfer.getData('text/plain');
        if (!childId || !this.dragState.type || this.dragState.type === 'nav') return;

        const dropTargetBox = e.target.closest('.visual-box:not(.dragging)');
        const newParentId = dropTargetBox ? dropTargetBox.dataset.id : this.project.id;
        const panelRect = this.visualContent.getBoundingClientRect();
        
        let newAbsoluteCanvasX, newAbsoluteCanvasY;

        if (this.dragState.type === 'box') {
            const mouseCanvasX = (e.clientX - panelRect.left - this.panX) / this.zoom;
            const mouseCanvasY = (e.clientY - panelRect.top - this.panY) / this.zoom;
            newAbsoluteCanvasX = mouseCanvasX - this.dragState.offsetX;
            newAbsoluteCanvasY = mouseCanvasY - this.dragState.offsetY;
        } else { // 'row'
            const newTopLeftX_view = e.clientX - this.dragState.offsetX;
            const newTopLeftY_view = e.clientY - this.dragState.offsetY;
            newAbsoluteCanvasX = (newTopLeftX_view - panelRect.left - this.panX) / this.zoom;
            newAbsoluteCanvasY = (newTopLeftY_view - panelRect.top - this.panY) / this.zoom;
        }

        let newRelativeX = newAbsoluteCanvasX;
        let newRelativeY = newAbsoluteCanvasY;

        if (dropTargetBox) {
            const newParentItem = this.itemMap.get(newParentId);
            if (newParentItem instanceof ClassDefinition && this.dragState.type === 'row') {
                 this.emit('moveItem', { childId, newParentId });
                 return;
            }

            const parentContentEl = dropTargetBox.querySelector('.visual-box-content');
            if (parentContentEl) {
                const parentContentRect = parentContentEl.getBoundingClientRect();
                const parentContentCanvasX = (parentContentRect.left - panelRect.left - this.panX) / this.zoom;
                const parentContentCanvasY = (parentContentRect.top - panelRect.top - this.panY) / this.zoom;
                
                newRelativeX -= parentContentCanvasX;
                newRelativeY -= parentContentCanvasY;
            }
        }
        
        this.emit('moveItem', { childId, newParentId, x: newRelativeX, y: newRelativeY });
    });

    this.visualContent.addEventListener('dragend', () => {
        this.visualContent.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
        this.dragState = {};
    });
  }

  renderNavToolbar() {
    this.navToolbar.innerHTML = `
      <button data-action="undo" title="Undo (Ctrl+Z)" disabled>↩️</button>
      <button data-action="redo" title="Redo (Ctrl+Y)" disabled>↪️</button>
      <span style="border-left: 1px solid #ccc; margin: 0 4px;"></span>
      <button data-action="add" data-type="Directory" title="${i18n.t('addDirectory')}">📁</button>
      <button data-action="add" data-type="File" title="${i18n.t('addFile')}">📄</button>
    `;
    this.undoBtn = this.navToolbar.querySelector('[data-action="undo"]');
    this.redoBtn = this.navToolbar.querySelector('[data-action="redo"]');
  }

  updateUndoRedoButtons(canUndo, canRedo) {
    if (this.undoBtn) this.undoBtn.disabled = !canUndo;
    if (this.redoBtn) this.redoBtn.disabled = !canRedo;
  }

  renderNav(project, selectedIds) {
    this.project = project;
    const renderNode = (item) => {
        const children = [].concat(item.files || [], item.definitions || [], item.fields || [], item.methods || []);
        const isSelected = selectedIds.has(item.id) ? 'selected' : '';
        const isDeleted = item.isDeleted ? 'deleted' : '';
        const classList = ['nav-item', isSelected, isDeleted].filter(Boolean).join(' ');
        const icon = item instanceof Directory ? '📁' : item instanceof File ? '📄' : item instanceof ClassDefinition ? 'C' : item instanceof FunctionDefinition ? 'ƒ' : 'V';
        return `<li><div class="${classList}" data-id="${item.id}" draggable="true"><span>${icon}</span><span class="nav-item-name">${item.name}</span></div>${children.length > 0 ? `<ul>${children.map(renderNode).join('')}</ul>` : ''}</li>`;
    };
    this.navTree.innerHTML = project ? `<ul>${renderNode(project)}</ul>` : '';
  }

  _getVisualBoxHTML(item) {
    const isFolded = this.foldedItems.has(item.id);
    const foldIcon = isFolded ? '+' : '-';
    let contentHtml = '';
    if (item instanceof ClassDefinition) contentHtml = this._renderClassContent(item);
    if (item instanceof FunctionDefinition) contentHtml = `<div>${item.signature}</div>`;
    if (item instanceof VariableDefinition) contentHtml = `<div>${item.variableType}</div>`;
    
    const actions = `
      <div class="actions">
          <button class="action-btn" data-action="toggle-fold" title="${i18n.t('fold')}/${i18n.t('unfold')}">${foldIcon}</button>
      </div>`;

    return `
      <div class="visual-box-header" draggable="true">
        <span class="visual-box-name">${item.name}</span>${actions}
      </div>
      <div class="visual-box-content ${isFolded ? 'collapsed': ''}">${contentHtml}</div>`;
  }

  _performLayout() {
    this.layoutUpdates = [];
    const allBoxes = Array.from(this.transformLayer.querySelectorAll('.visual-box'));
    allBoxes.sort((a, b) => a.querySelectorAll('.visual-box').length - b.querySelectorAll('.visual-box').length);

    allBoxes.forEach(box => {
      const contentArea = box.querySelector('.visual-box-content');
      if (!contentArea || contentArea.classList.contains('collapsed')) {
        if (contentArea) { contentArea.style.minWidth = ''; contentArea.style.minHeight = ''; }
        return;
      }
      
      const childBoxes = Array.from(contentArea.children).filter(el => el.classList.contains('visual-box'));
      const PADDING = 8;

      let minX = PADDING, minY = PADDING;
      if (childBoxes.length > 0) {
        minX = childBoxes.reduce((min, child) => Math.min(min, child.offsetLeft), Infinity);
        minY = childBoxes.reduce((min, child) => Math.min(min, child.offsetTop), Infinity);
      }
      const shiftX = minX < PADDING ? PADDING - minX : 0;
      const shiftY = minY < PADDING ? PADDING - minY : 0;

      let maxX = 0, maxY = 0;
      childBoxes.forEach(child => {
          const newX = child.offsetLeft + shiftX;
          const newY = child.offsetTop + shiftY;
          if (shiftX > 0 || shiftY > 0) {
              child.style.left = `${newX}px`;
              child.style.top = `${newY}px`;
              this.layoutUpdates.push({ id: child.dataset.id, x: newX, y: newY });
          }
          maxX = Math.max(maxX, newX + child.offsetWidth);
          maxY = Math.max(maxY, newY + child.offsetHeight);
      });
      
      const fragment = document.createDocumentFragment();
      childBoxes.forEach(c => fragment.appendChild(c));

      const tables = Array.from(contentArea.querySelectorAll('.class-table'));
      const inputs = Array.from(contentArea.querySelectorAll('.class-table input'));

      tables.forEach(t => t.style.width = 'auto');
      inputs.forEach(i => i.style.width = 'auto');
      
      const intrinsicWidth = contentArea.scrollWidth;
      const intrinsicHeight = contentArea.scrollHeight;
      
      inputs.forEach(i => i.style.width = '');
      tables.forEach(t => t.style.width = '');
      contentArea.appendChild(fragment);

      const requiredWidth = Math.max(maxX, intrinsicWidth) + PADDING;
      const requiredHeight = Math.max(maxY, intrinsicHeight) + PADDING;
      
      contentArea.style.minWidth = `${requiredWidth}px`;
      contentArea.style.minHeight = `${requiredHeight}px`;
      
      void box.offsetHeight;
    });
  }

  _renderNodeRecursive(item, parentElement) {
    const box = document.createElement('div');
    const classList = ['visual-box', item.isDeleted ? 'deleted' : ''].filter(Boolean).join(' ');
    box.className = classList;
    box.dataset.id = item.id; box.dataset.type = item.constructor.name;
    box.style.left = `${item.x || 4}px`; box.style.top = `${item.y || 4}px`;
    box.innerHTML = this._getVisualBoxHTML(item);
    parentElement.appendChild(box);

    if (this.foldedItems.has(item.id)) return;
    const contentArea = box.querySelector('.visual-box-content');
    const children = [].concat(item.files || [], item.definitions || []);
    if (contentArea && children.length > 0) {
      children.forEach(child => this._renderNodeRecursive(child, contentArea));
    }
  }

  renderVisual(project) {
    this.project = project;
    this.transformLayer.innerHTML = '';
    if (!project) return;
    this._renderNodeRecursive(project, this.transformLayer);
    const projectBox = this.transformLayer.querySelector(`[data-id="${project.id}"]`);
    if (projectBox) {
        projectBox.style.border = 'none';
        projectBox.style.boxShadow = 'none';
        projectBox.style.background = 'transparent';
        projectBox.style.left = '0'; projectBox.style.top = '0';
        const header = projectBox.querySelector('.visual-box-header');
        if (header) header.style.display = 'none';
    }
    this._performLayout();
  }

  _renderClassContent(classDef) {
    const renderRow = (item, type) => `<tr data-id="${item.id}" draggable="true">
        <td class="drag-handle">⠿</td>
        <td><input value="${item.name}" data-id="${item.id}" data-property="name"></td>
        <td><input value="${type === 'method' ? item.signature : item.variableType}" data-id="${item.id}" data-property="${type === 'method' ? 'signature' : 'variableType'}"></td>
      </tr>`;
    return `
      <table class="class-table"><thead><tr><th style="width:16px"></th><th>${i18n.t('fields')}</th><th>${i18n.t('type')}</th></tr></thead><tbody>${classDef.fields.map(f => renderRow(f, 'field')).join('')}</tbody></table>
      <table class="class-table"><thead><tr><th style="width:16px"></th><th>${i18n.t('methods')}</th><th>${i18n.t('signature')}</th></tr></thead><tbody>${classDef.methods.map(m => renderRow(m, 'method')).join('')}</tbody></table>`;
  }

  renderProperties(selectedIds, itemMap) {
    if (selectedIds.size !== 1) {
        this.propContent.innerHTML = ''; 
        return; 
    }

    const [id] = selectedIds;
    const item = itemMap.get(id);
    if (!item) { this.propContent.innerHTML = ''; return; }

    let specificProps = '';
    if (item instanceof FunctionDefinition) {
        specificProps = `<div class="prop-group"><label>${i18n.t('signature')}</label><input type="text" value="${item.signature}" data-id="${item.id}" data-property="signature"></div>`;
    }
    if (item instanceof VariableDefinition) {
        specificProps = `<div class="prop-group"><label>${i18n.t('type')}</label><input type="text" value="${item.variableType}" data-id="${item.id}" data-property="variableType"></div>`;
    }

    this.propContent.innerHTML = `
      <div class="prop-group"><label>${i18n.t('name')}</label><input type="text" value="${item.name}" data-id="${item.id}" data-property="name"></div>
      ${specificProps}
      <div class="prop-group"><label>${i18n.t('description')}</label><textarea data-id="${item.id}" data-property="description">${item.description}</textarea></div>`;
  }
  
  findParentId(childId) {
    if (!this.itemMap) return null;
    for (const item of this.itemMap.values()) {
      const children = [].concat(item.files || [], item.definitions || [], item.fields || [], item.methods || []);
      if (children.some(child => child.id === childId)) {
        return item.id;
      }
    }
    return this.project?.id || null;
  }

  render(model) {
    const { project, selectedIds, itemMap } = model;
    this.itemMap = itemMap;
    this.selectedIds = selectedIds;

    this.renderNavToolbar();
    this.renderNav(project, selectedIds);
    this.renderVisual(project);
    this.renderProperties(selectedIds, itemMap);

    document.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'));
    
    for (const selectedId of selectedIds) {
      let boxToSelectId = selectedId;
      const currentSelectedItem = itemMap.get(selectedId);

      const navItem = this.navTree.querySelector(`.nav-item[data-id="${selectedId}"]`);
      if (navItem) navItem.classList.add('selected');

      if (currentSelectedItem && (currentSelectedItem instanceof VariableDefinition || currentSelectedItem instanceof FunctionDefinition)) {
          const parentId = this.findParentId(selectedId);
          const parentItem = itemMap.get(parentId);
          if (parentItem instanceof ClassDefinition) {
              boxToSelectId = parentId;
              const selectedRow = this.transformLayer.querySelector(`tr[data-id="${selectedId}"]`);
              if (selectedRow) selectedRow.classList.add('selected');
          }
      }

      const selectedBox = this.transformLayer.querySelector(`.visual-box[data-id="${boxToSelectId}"]`);
      if (selectedBox) selectedBox.classList.add('selected');
    }
  }
}
