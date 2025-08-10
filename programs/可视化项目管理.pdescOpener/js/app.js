import * as Commands from './commands.js'
import { View } from './view.js'
import * as Model from './model.js'
import { i18n } from './i18n.js'

export class App {
  constructor() {
    this.view = new View()
    this.project = null
    this.selectedIds = new Set()
    this.itemMap = new Map()
    this.commandHistory = new Commands.CommandHistory()

    this.bindViewHandlers()
    this.registerMenus()
    this.registerApis()

    this.commandHistory.on('change', ({ canUndo, canRedo }) => {
      this.view.updateUndoRedoButtons(canUndo, canRedo)
    })

    this.start()
  }

  async start() {
    await this.loadProjectFromFile()
  }

  undo() {
    this.commandHistory.undo()
  }

  redo() {
    this.commandHistory.redo()
  }

  async loadProjectFromFile() {
    this.commandHistory.clear()
    if (!window.$file?.read) {
      this.loadInitialProject()
      return
    }
    try {
      const buffer = await $file.read()
      const jsonString = new TextDecoder().decode(buffer)
      this.project = Model.fromJSON(jsonString)
      Model.updateNextId(this.project) // Ensure new items don't have conflicting IDs
      await this._verifyProjectFiles()
      this.selectedIds.clear()
      this.selectedIds.add(this.project.id)
      this._setupModelListeners()
      this.render()
    } catch (e) {
      console.log('Failed to load project from file, creating a new one.', e)
      this.loadInitialProject()
    }
  }

  _rebuildItemMap() {
    this.itemMap.clear()
    if (!this.project) return
    const queue = [this.project]
    while (queue.length > 0) {
      const current = queue.shift()
      this.itemMap.set(current.id, current)
      const children = [].concat(
        current.files || [],
        current.definitions || [],
        current.fields || [],
        current.methods || [],
      )
      queue.push(...children)
    }
  }

  _setupModelListeners() {
    this._rebuildItemMap()
    this.itemMap.forEach((item) => {
      item.listeners = {} // Clear old listeners
      item.on('change', (event) => {
        if (event.type === 'add' || event.type === 'remove') {
          this._setupModelListeners()
        }
        this.render()
      })
    })
  }

  loadInitialProject() {
    this.commandHistory.clear()
    this.project = new Model.Project({ name: i18n.t('newProject') })
    const dir = new Model.Directory({ name: 'src', x: 8, y: 8 })
    const file = new Model.File({ name: 'main.js', x: 8, y: 8 })
    const myClass = new Model.ClassDefinition({ name: 'MyClass', x: 8, y: 8 })
    myClass.addField(
      new Model.VariableDefinition({ name: 'count', variableType: 'number' }),
    )
    myClass.addMethod(
      new Model.FunctionDefinition({ name: 'run', signature: '(): void' }),
    )
    file.addDefinition(myClass)
    dir.addFile(file)
    this.project.addFile(dir)

    this.selectedIds.clear()
    this.selectedIds.add(this.project.id)
    this._setupModelListeners()
    this.render()
  }

  bindViewHandlers() {
    this.view.on('select', (payload) => this.handleSelect(payload))
    this.view.on('update', ({ id, property, value }) =>
      this.handleUpdate(id, property, value),
    )
    this.view.on('rename', ({ id, name }) => this.handleRename(id, name))
    this.view.on('add', (payload) => this.handleAdd(payload))
    this.view.on('remove', ({ id }) => this.handleRemove(id))
    this.view.on('moveItem', (data) => this.handleMoveItem(data))
    this.view.on('rearrange', (payload) => this.handleRearrange(payload))
    this.view.on('undo', () => this.undo())
    this.view.on('redo', () => this.redo())
  }

  handleSelect({ ids, metaKey, isRangeSelect = false }) {
    if (!Array.isArray(ids)) ids = [ids] // Ensure ids is an array

    if (!metaKey) {
      // Normal click or marquee drag without meta key: replace selection.
      // Exception: if it's a single click on an already-selected item, do nothing.
      if (
        !isRangeSelect &&
        ids.length === 1 &&
        this.selectedIds.size === 1 &&
        this.selectedIds.has(ids[0])
      ) {
        return
      }
      this.selectedIds.clear()
      ids.forEach((id) => this.selectedIds.add(id))
    } else {
      // With meta key:
      if (isRangeSelect) {
        // Add all items from marquee to selection.
        ids.forEach((id) => this.selectedIds.add(id))
      } else {
        // Single click with meta key: toggle.
        if (ids.length === 1) {
          const id = ids[0]
          if (this.selectedIds.has(id)) {
            this.selectedIds.delete(id)
          } else {
            this.selectedIds.add(id)
          }
        }
      }
    }
    this.render()
  }

  handleUpdate(id, property, value) {
    const item = this.itemMap.get(id)
    if (!item) return

    let oldValue
    if (property === 'name') oldValue = item.name
    else if (property === 'description') oldValue = item.description
    else if (property === 'signature') oldValue = item.signature
    else if (property === 'variableType') oldValue = item.variableType

    if (oldValue === value) return

    const command = new Commands.UpdateCommand(this, {
      id,
      property,
      newValue: value,
    })
    this.commandHistory.execute(command)
  }

  _updateItem(id, property, value) {
    const item = this.itemMap.get(id)
    if (!item) return

    if (property === 'name') {
      item.rename(value)
    } else if (property === 'description') {
      item.description = value
      item.emit('change', { type: 'update', target: item })
    } else if (property === 'signature' && 'setSignature' in item) {
      item.setSignature(value)
    } else if (property === 'variableType' && 'setType' in item) {
      item.setType(value)
    } else {
      this.render()
    }
  }

  handleRename(id, name) {
    this.handleUpdate(id, 'name', name)
  }

  handleAdd({ id: parentId, type, x, y }) {
    const command = new Commands.AddCommand(this, {
      parentId,
      type,
      options: { x, y },
    })
    this.commandHistory.execute(command)
  }

  _addItem(parentId, type, options) {
    const parent = this.itemMap.get(parentId)
    if (!parent) return null
    let newItem

    let xPos = options.x
    let yPos = options.y

    if (xPos === undefined || yPos === undefined) {
      const children = parent.files || parent.definitions || []
      yPos = 8
      xPos = 8
      if (children.length > 0) {
        const PADDING_BELOW = 8
        const bottomMostPoint = children.reduce((maxBottom, child) => {
          const estimatedHeight = 120 // This is a rough guess
          return Math.max(maxBottom, (child.y || 0) + estimatedHeight)
        }, 0)
        yPos = bottomMostPoint + PADDING_BELOW
      }
    }

    const finalOptions = { ...options, x: xPos, y: yPos }

    if (
      (type === 'Directory' || type === 'File') &&
      (parent instanceof Model.Project || parent instanceof Model.Directory)
    ) {
      newItem =
        type === 'Directory'
          ? new Model.Directory(finalOptions)
          : new Model.File(finalOptions)
      parent.addFile(newItem)
    } else if (
      ['ClassDefinition', 'FunctionDefinition', 'VariableDefinition'].includes(
        type,
      ) &&
      parent instanceof Model.File
    ) {
      if (type === 'ClassDefinition')
        newItem = new Model.ClassDefinition(finalOptions)
      if (type === 'FunctionDefinition')
        newItem = new Model.FunctionDefinition(finalOptions)
      if (type === 'VariableDefinition')
        newItem = new Model.VariableDefinition(finalOptions)
      parent.addDefinition(newItem)
    } else if (type === 'field' && parent instanceof Model.ClassDefinition) {
      newItem = new Model.VariableDefinition({ name: 'newField' })
      parent.addField(newItem)
    } else if (type === 'method' && parent instanceof Model.ClassDefinition) {
      newItem = new Model.FunctionDefinition({ name: 'newMethod' })
      parent.addMethod(newItem)
    }

    if (newItem) {
      this._setupModelListeners()
      this.render()
      return newItem
    }
    return null
  }

  findParent(root, childId) {
    if (!root || !childId || root.id === childId) return null
    const queue = [root]
    while (queue.length > 0) {
      const current = queue.shift()
      const children = [].concat(
        current.files || [],
        current.definitions || [],
        current.fields || [],
        current.methods || [],
      )
      for (const child of children) {
        if (child.id === childId) {
          return current
        }
        if (child.files || child.definitions || child.fields || child.methods) {
          queue.push(child)
        }
      }
    }
    return null
  }

  handleRemove(id) {
    const command = new Commands.RemoveCommand(this, { id })
    this.commandHistory.execute(command)
  }

  _removeItem(id) {
    const itemToRemove = this.itemMap.get(id)
    if (!itemToRemove || itemToRemove === this.project) return

    const parent = this.findParent(this.project, id)
    if (!parent) return

    if (parent.removeFile && parent.files?.includes(itemToRemove)) {
      parent.removeFile(itemToRemove)
    } else if (
      parent.removeDefinition &&
      parent.definitions?.includes(itemToRemove)
    ) {
      parent.removeDefinition(itemToRemove)
    } else if (parent.removeField && parent.fields?.includes(itemToRemove)) {
      parent.removeField(itemToRemove)
    } else if (parent.removeMethod && parent.methods?.includes(itemToRemove)) {
      parent.removeMethod(itemToRemove)
    }

    this.selectedIds.delete(id)
    if (this.selectedIds.size === 0) {
      this.selectedIds.add(parent.id)
    }
    this._setupModelListeners()
    this.render()
  }

  _addRestoredItem(parentId, itemData) {
    const parent = this.itemMap.get(parentId)
    if (!parent) return

    const newItem = Model.fromJSON(itemData)

    let addAction = null
    if (
      (newItem instanceof Model.File || newItem instanceof Model.Directory) &&
      (parent instanceof Model.Project || parent instanceof Model.Directory)
    ) {
      addAction = parent.addFile.bind(parent)
    } else if (
      newItem instanceof Model.Definition &&
      parent instanceof Model.File
    ) {
      addAction = parent.addDefinition.bind(parent)
    } else if (
      newItem instanceof Model.VariableDefinition &&
      parent instanceof Model.ClassDefinition
    ) {
      addAction = parent.addField.bind(parent)
    } else if (
      newItem instanceof Model.FunctionDefinition &&
      parent instanceof Model.ClassDefinition
    ) {
      addAction = parent.addMethod.bind(parent)
    }

    if (addAction) {
      addAction(newItem)
      // The add operation should trigger events that cause a render and listener setup,
      // but we do it explicitly to be safe.
      this._setupModelListeners()
      this.render()
    }
  }

  handleMoveItem({ childId, newParentId, x, y }) {
    const child = this.itemMap.get(childId)
    const newParent = this.itemMap.get(newParentId)
    if (!child || !newParent || childId === newParentId) {
      this.render()
      return
    }

    const command = new Commands.MoveCommand(this, {
      childId,
      newParentId,
      x,
      y,
    })
    this.commandHistory.execute(command)
  }

  _moveItem(childId, newParentId, x, y) {
    const child = this.itemMap.get(childId)
    const newParent = this.itemMap.get(newParentId)
    if (!child || !newParent) return

    const oldParent = this.findParent(this.project, childId)
    if (!oldParent) return

    if (oldParent.id === newParentId) {
      if (x !== undefined && y !== undefined && 'x' in child) {
        child.x = x
        child.y = y
        this.render()
      }
      return
    }

    let removeAction = null
    if (oldParent.removeFile && oldParent.files?.includes(child))
      removeAction = oldParent.removeFile.bind(oldParent)
    else if (
      oldParent.removeDefinition &&
      oldParent.definitions?.includes(child)
    )
      removeAction = oldParent.removeDefinition.bind(oldParent)
    else if (oldParent.removeField && oldParent.fields?.includes(child))
      removeAction = oldParent.removeField.bind(oldParent)
    else if (oldParent.removeMethod && oldParent.methods?.includes(child))
      removeAction = oldParent.removeMethod.bind(oldParent)

    let addAction = null
    if (
      (child instanceof Model.File || child instanceof Model.Directory) &&
      (newParent instanceof Model.Project ||
        newParent instanceof Model.Directory)
    ) {
      addAction = newParent.addFile.bind(newParent)
    } else if (
      child instanceof Model.Definition &&
      newParent instanceof Model.File
    ) {
      addAction = newParent.addDefinition.bind(newParent)
    } else if (
      child instanceof Model.VariableDefinition &&
      newParent instanceof Model.ClassDefinition
    ) {
      addAction = newParent.addField.bind(newParent)
    } else if (
      child instanceof Model.FunctionDefinition &&
      newParent instanceof Model.ClassDefinition
    ) {
      addAction = newParent.addMethod.bind(newParent)
    }

    if (removeAction && addAction) {
      removeAction(child, { silent: true })
      addAction(child, { silent: true })

      if (
        (newParent instanceof Model.Project ||
          newParent instanceof Model.Directory ||
          newParent instanceof Model.File) &&
        'x' in child
      ) {
        child.x = x !== undefined ? x : 8
        child.y = y !== undefined ? y : 8
      }

      this._setupModelListeners()
      this.render()
    } else {
      this.render()
    }
  }

  handleRearrange({ parentId, positions }) {
    if (!positions || positions.length === 0) return
    const command = new Commands.RearrangeCommand(this, {
      parentId,
      newPositions: positions,
    })
    this.commandHistory.execute(command)
  }

  render() {
    this.view.render({
      project: this.project,
      selectedIds: this.selectedIds,
      itemMap: this.itemMap,
    })
    const layoutUpdates = this.view.layoutUpdates || []
    if (layoutUpdates.length > 0) {
      layoutUpdates.forEach((update) => {
        const item = this.itemMap.get(update.id)
        if (item) {
          item.x = update.x
          item.y = update.y
        }
      })
      this.view.layoutUpdates = []
    }
  }

  async _verifyProjectFiles() {
    if (!this.project || !$file?.readDir) return

    const actualFilesMap = new Map()
    try {
      const actualFiles = await $file.readDir('', { recursive: true })
      actualFiles.forEach((f) => {
        const normalizedPath = f.name.replace(/\\/g, '/')
        actualFilesMap.set(normalizedPath, f.type)
      })
    } catch (e) {
      console.error('Failed to read directory for verification:', e)
      return
    }
    const actualPaths = new Set(actualFilesMap.keys())

    const projectPaths = new Set()
    const projectPathToItemMap = new Map()

    const traverseAndMark = (item, parentPath) => {
      if (!(item instanceof Model.Directory || item instanceof Model.File))
        return
      const currentPath = parentPath ? `${parentPath}/${item.name}` : item.name
      projectPaths.add(currentPath)
      projectPathToItemMap.set(currentPath, item)
      item.isDeleted = !actualPaths.has(currentPath)
      if (item instanceof Model.Directory && item.files) {
        for (const child of item.files) {
          traverseAndMark(child, currentPath)
        }
      }
    }

    if (this.project.files) {
      for (const child of this.project.files) {
        traverseAndMark(child, '')
      }
    }
    projectPathToItemMap.set('', this.project)

    const newPaths = [...actualPaths].filter((p) => !projectPaths.has(p))

    if (newPaths.length > 0) {
      newPaths.sort((a, b) => a.split('/').length - b.split('/').length)

      for (const path of newPaths) {
        const parts = path.split('/')
        const name = parts.pop()
        const parentPath = parts.join('/')
        const parentItem = projectPathToItemMap.get(parentPath)

        if (
          parentItem &&
          (parentItem instanceof Model.Project ||
            parentItem instanceof Model.Directory)
        ) {
          const type = actualFilesMap.get(path)
          let newItem
          const children = parentItem.files || []
          let yPos = 8,
            xPos = 8
          if (children.length > 0) {
            const PADDING_BELOW = 8
            const bottomMostPoint = children.reduce((maxBottom, child) => {
              const estimatedHeight = 120
              return Math.max(maxBottom, (child.y || 0) + estimatedHeight)
            }, 0)
            yPos = bottomMostPoint + PADDING_BELOW
          }

          const options = { name, x: xPos, y: yPos }
          if (type === 'directory') newItem = new Model.Directory(options)
          else if (type === 'file') newItem = new Model.File(options)

          if (newItem) {
            parentItem.addFile(newItem, { silent: true })
            projectPathToItemMap.set(path, newItem)
          }
        } else {
          console.warn(
            `Could not find parent '${parentPath}' in project model for new item '${path}'. Skipping.`,
          )
        }
      }
      this._setupModelListeners()
    }
  }

  async registerApis() {
    $window.onGetSelection(() => {
      return ''
    })
  }

  async registerMenus() {
    await $window.registerMenus(
      window.$file
        ? {
            id: 'file.save',
            key: 'M-S',
            name: i18n.t('save'),
            execute: async ({ menu }) => {
              if (!$file?.write) return
              menu.enabled = true
              try {
                const jsonString = JSON.stringify(
                  this.project.toJSON(),
                  null,
                  2,
                )
                await $file.write(jsonString)
              } catch (e) {
                console.error('Failed to save file:', e)
              } finally {
                menu.enabled = false
              }
            },
          }
        : undefined,
      {
        id: 'undo',
        name: i18n.t('undo'),
        hidden: true,
        key: 'M-Z',
        execute: () => {
          this.undo()
        },
      },
      {
        id: 'redo',
        name: i18n.t('redo'),
        hidden: true,
        key: 'M-S-Z',
        execute: () => {
          this.redo()
        },
      },
    )
  }
}
