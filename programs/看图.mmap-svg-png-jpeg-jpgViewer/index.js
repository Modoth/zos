class Observable {
  constructor(value) {
    this._value = value
    this._listeners = []
  }
  subscribe(listener) {
    this._listeners.push(listener)
    listener(this._value)
    return () => {
      this._listeners = this._listeners.filter((l) => l !== listener)
    }
  }
  get() {
    return this._value
  }
  set(newValue) {
    if (this._value !== newValue) {
      this._value = newValue
      this._listeners.forEach((l) => l(this._value))
    }
  }
}

const LANG_PACKS = {
  zh: {
    save: '保存 (Ctrl+S)',
    saved: '已保存',
    saving: '保存中...',
    theme: '主题',
    language: '语言',
    imageInfo: '图片信息',
    dimensions: '尺寸',
    type: '类型',
    zoomIn: '+',
    zoomOut: '-',
    rotateCW: '⟳',
    rotateCCW: '⟲',
    resetView: '重置',
    pickColor: '取色',
    pickedColor: '拾取颜色',
    colorPalette: '色彩主题',
    extractPalette: '提取',
    loading: '加载中...',
    noImage: '无图片',
    togglePanel: '信息',
  },
  en: {
    save: 'Save (Ctrl+S)',
    saved: 'Saved',
    saving: 'Saving...',
    theme: 'Theme',
    language: 'Language',
    imageInfo: 'Image Info',
    dimensions: 'Dimensions',
    type: 'Type',
    zoomIn: 'Zoom In (+)',
    zoomOut: 'Zoom Out (-)',
    rotateCW: 'Rotate CW (r)',
    rotateCCW: 'Rotate CCW (Shift+r)',
    resetView: 'Reset View (0)',
    pickColor: 'Pick Color',
    pickedColor: 'Picked Color',
    colorPalette: 'Color Palette',
    extractPalette: 'Extract',
    loading: 'Loading...',
    noImage: 'No Image',
    togglePanel: 'Info',
  },
}

const AppModel = {
  image: new Observable(null),
  imageInfo: new Observable({ width: 0, height: 0, type: '' }),
  transform: new Observable({ scale: 1, rotation: 0, x: 0, y: 0 }),
  settings: new Observable({ theme: 'light', lang: 'zh' }),
  uiState: new Observable({
    isColorPickerActive: false,
    isPanning: false,
    isPanelVisible: false,
  }),
  pickedColor: new Observable(null),
  colorPalette: new Observable([]),
}

const Services = {
  Localization: {
    t(key) {
      return LANG_PACKS[AppModel.settings.get().lang][key] || key
    },
  },
  File: {
    async load() {
      if (typeof $file !== 'undefined' && $file.read) {
        try {
          let path = await $file.path()
          if (path.endsWith('.mmap')) {
            path += '.gen.svg'
          }
          const image = new Image()
          image.onload = () => {
            AppModel.imageInfo.set({
              width: image.naturalWidth,
              height: image.naturalHeight,
              type: 'N/A',
            })
            AppModel.image.set(image)
          }
          image.onerror = () => AppModel.image.set(null)
          image.src = path
        } catch (e) {
          console.error('File read error:', e)
          AppModel.image.set(null)
        }
      } else {
        AppModel.image.set(null)
      }
    },
    async save(canvas) {
      if (typeof $file !== 'undefined' && $file.write) {
        return new Promise((resolve, reject) => {
          canvas.toBlob(async (blob) => {
            if (blob) {
              try {
                await $file.write(await blob.arrayBuffer())
                resolve()
              } catch (e) {
                reject(e)
              }
            } else {
              reject(new Error('Failed to create blob.'))
            }
          }, AppModel.imageInfo.get().type)
        })
      }
      return Promise.reject('Save function not available.')
    },
  },
  ColorExtractor: {
    extract(image, count = 8) {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      const maxDim = 100
      let w = image.width,
        h = image.height
      if (w > h) {
        if (w > maxDim) {
          h *= maxDim / w
          w = maxDim
        }
      } else {
        if (h > maxDim) {
          w *= maxDim / h
          h = maxDim
        }
      }
      canvas.width = w
      canvas.height = h
      ctx.drawImage(image, 0, 0, w, h)
      const data = ctx.getImageData(0, 0, w, h).data,
        counts = {}
      for (let i = 0; i < data.length; i += 4) {
        const key = `${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`
        counts[key] = (counts[key] || 0) + 1
      }
      return Object.keys(counts)
        .sort((a, b) => counts[b] - counts[a])
        .slice(0, count)
        .map((key) => key.split(',').map((c) => parseInt(c, 10) << 4))
        .map(([r, g, b]) => ({ r, g, b }))
    },
  },
}

class ViewModel {
  constructor(model, services, view) {
    this.model = model
    this.services = services
    this.view = view
    this.lastPanPoint = { x: 0, y: 0 }
    this.gestureState = { pointers: [], initialDist: 0, initialAngle: 0 }
  }

  init() {
    this.view.init(this)
    this.bindModelToView()
    this.registerMenus()
    this.services.File.load()
  }

  bindModelToView() {
    this.model.image.subscribe((img) => {
      this.view.renderImage(img, this.model.transform.get())
      this.view.toggleSidePanel(!!img)
      if (img) {
        this.fitToScreen()
      } else {
        this.model.colorPalette.set([])
        this.model.pickedColor.set(null)
      }
    })
    this.model.transform.subscribe((transform) =>
      this.view.renderImage(this.model.image.get(), transform),
    )
    this.model.settings.subscribe((settings) =>
      this.view.applySettings(settings),
    )
    this.model.uiState.subscribe((state) => this.view.updateUIState(state))
    this.model.pickedColor.subscribe((color) =>
      this.view.updatePickedColor(color),
    )
    this.model.colorPalette.subscribe((palette) =>
      this.view.updateColorPalette(palette),
    )
    this.model.imageInfo.subscribe((info) => this.view.updateImageInfo(info))
  }

  async registerMenus() {
    const t = this.services.Localization.t
    const menus = []
    menus.push(
      {
        id: 'resetView',
        name: t('resetView'),
        execute: () => this.resetTransform(),
      },
      { id: 'zoomIn', name: t('zoomIn'), execute: () => this.zoom(1.2) },
      { id: 'zoomOut', name: t('zoomOut'), execute: () => this.zoom(0.8) },
      { id: 'rotateCW', name: t('rotateCW'), execute: () => this.rotate(15) },
      {
        id: 'rotateCCW',
        name: t('rotateCCW'),
        execute: () => this.rotate(-15),
      },
      {
        id: 'togglePanel',
        name: t('togglePanel'),
        execute: () => this.toggleInfoPanel(),
      },

      {
        id: 'pickColor',
        name: t('pickColor'),
        execute: () => this.toggleColorPicker(),
      },
    )
    if (typeof $window !== 'undefined' && $window.registerMenus) {
      const [togglePanelMenu, pickColorMenu] = (
        await $window.registerMenus(...menus)
      ).slice(-2)
      this.model.uiState.subscribe(
        ({ isColorPickerActive, isPanelVisible }) => {
          if (!isColorPickerActive !== !pickColorMenu.notified) {
            pickColorMenu.notified = isColorPickerActive
          }
          if (!isPanelVisible !== !togglePanelMenu.notified) {
            togglePanelMenu.notified = isPanelVisible
          }
        },
      )
    }
  }

  fitToScreen() {
    const image = this.model.image.get()
    if (!image) return
    const { clientWidth: cW, clientHeight: cH } = this.view.dom.canvasContainer
    const scale =
      Math.min(cW / image.naturalWidth, cH / image.naturalHeight) * 0.98
    this.model.transform.set({ x: 0, y: 0, rotation: 0, scale: scale })
  }

  zoom(factor) {
    const t = { ...this.model.transform.get() }
    t.scale = Math.max(0.1, Math.min(20, t.scale * factor))
    this.model.transform.set(t)
  }
  rotate(deg) {
    const t = { ...this.model.transform.get() }
    t.rotation = (t.rotation + deg) % 360
    this.model.transform.set(t)
  }
  pan(dx, dy) {
    const t = { ...this.model.transform.get() }
    t.x += dx
    t.y += dy
    this.model.transform.set(t)
  }
  resetTransform() {
    this.fitToScreen()
  }
  toggleColorPicker() {
    const s = { ...this.model.uiState.get() }
    s.isColorPickerActive = !s.isColorPickerActive
    if (s.isColorPickerActive) {
      s.isPanelVisible = true
    }
    this.model.uiState.set(s)
  }
  toggleInfoPanel() {
    const s = { ...this.model.uiState.get() }
    s.isPanelVisible = !s.isPanelVisible
    this.model.uiState.set(s)
  }
  pickColor(x, y) {
    if (this.model.image.get())
      this.model.pickedColor.set(this.view.getColorAt(x, y))
  }
  extractPalette() {
    if (this.model.image.get())
      this.model.colorPalette.set(
        this.services.ColorExtractor.extract(this.model.image.get()),
      )
  }

  async saveImageWithTransforms() {
    const image = this.model.image.get()
    if (!image) return
    this.view.showMessage(this.services.Localization.t('saving'))
    const offscreenCanvas = document.createElement('canvas'),
      ctx = offscreenCanvas.getContext('2d')
    const rad = (this.model.transform.get().rotation * Math.PI) / 180,
      cos = Math.cos(rad),
      sin = Math.sin(rad)
    const w = Math.abs(image.width * cos) + Math.abs(image.height * sin),
      h = Math.abs(image.width * sin) + Math.abs(image.height * cos)
    offscreenCanvas.width = w
    offscreenCanvas.height = h
    ctx.translate(w / 2, h / 2)
    ctx.rotate(rad)
    ctx.drawImage(
      image,
      -image.width / 2,
      -image.height / 2,
      image.width,
      image.height,
    )
    try {
      await this.services.File.save(offscreenCanvas)
      this.view.showMessage(this.services.Localization.t('saved'), 1500)
    } catch (e) {
      this.view.showMessage('Save failed', 2000)
    }
  }

  handleKeyDown(e) {
    if (e.key === '=' || e.key === '+') this.zoom(1.1)
    if (e.key === '-') this.zoom(0.9)
    if (e.key === 'r') this.rotate(e.shiftKey ? -15 : 15)
    if (e.key === '0') this.resetTransform()
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault()
      this.saveImageWithTransforms()
    }
  }

  handlePointerDown(e) {
    if (this.model.uiState.get().isColorPickerActive) {
      this.pickColor(e.clientX, e.clientY)
      return
    }
    if (!this.model.image.get()) return
    this.gestureState.pointers.push(e)
    this.view.dom.canvasContainer.setPointerCapture(e.pointerId)
    if (this.gestureState.pointers.length === 1) {
      this.model.uiState.set({ ...this.model.uiState.get(), isPanning: true })
      this.lastPanPoint = { x: e.clientX, y: e.clientY }
    } else if (this.gestureState.pointers.length === 2) {
      const [p1, p2] = this.gestureState.pointers
      this.gestureState.initialDist = Math.hypot(
        p1.clientX - p2.clientX,
        p1.clientY - p2.clientY,
      )
      this.gestureState.initialAngle = Math.atan2(
        p2.clientY - p1.clientY,
        p2.clientX - p1.clientX,
      )
    }
  }

  handlePointerMove(e) {
    const index = this.gestureState.pointers.findIndex(
      (p) => p.pointerId === e.pointerId,
    )
    if (index === -1) return
    this.gestureState.pointers[index] = e
    if (
      this.model.uiState.get().isColorPickerActive ||
      !this.model.uiState.get().isPanning
    )
      return
    if (this.gestureState.pointers.length === 1) {
      const dx = e.clientX - this.lastPanPoint.x,
        dy = e.clientY - this.lastPanPoint.y
      this.pan(dx, dy)
      this.lastPanPoint = { x: e.clientX, y: e.clientY }
    } else if (this.gestureState.pointers.length === 2) {
      const [p1, p2] = this.gestureState.pointers,
        newDist = Math.hypot(p1.clientX - p2.clientX, p1.clientY - p2.clientY)
      const newAngle = Math.atan2(
        p2.clientY - p1.clientY,
        p2.clientX - p1.clientX,
      )
      this.zoom(newDist / this.gestureState.initialDist)
      this.gestureState.initialDist = newDist
      this.rotate(((newAngle - this.gestureState.initialAngle) * 180) / Math.PI)
      this.gestureState.initialAngle = newAngle
    }
  }

  handlePointerUp(e) {
    this.gestureState.pointers = this.gestureState.pointers.filter(
      (p) => p.pointerId !== e.pointerId,
    )
    this.view.dom.canvasContainer.releasePointerCapture(e.pointerId)
    if (this.gestureState.pointers.length < 2) {
      this.gestureState.initialDist = 0
      this.gestureState.initialAngle = 0
    }
    if (this.gestureState.pointers.length < 1) {
      this.model.uiState.set({ ...this.model.uiState.get(), isPanning: false })
    }
  }

  handleWheel(e) {
    if (!this.model.image.get()) return
    e.preventDefault()
    this.zoom(e.deltaY < 0 ? 1.1 : 0.9)
  }
}

const View = {
  init(viewModel) {
    this.vm = viewModel
    this.dom = {
      body: document.body,
      canvasContainer: document.getElementById('image-canvas-container'),
      canvas: document.getElementById('image-canvas'),
      sidePanel: document.getElementById('side-panel'),
      colorSwatch: document.getElementById('color-swatch'),
      paletteGrid: document.getElementById('palette-grid'),
      messageCenter: document.getElementById('message-center'),
    }
    this.ctx = this.dom.canvas.getContext('2d')
    this.bindDOMEvents()
    this.setupBindings()
    this.applySettings(AppModel.settings.get())
  },
  bindDOMEvents() {
    this.dom.canvasContainer.addEventListener('pointerdown', (e) =>
      this.vm.handlePointerDown(e),
    )
    this.dom.canvasContainer.addEventListener('pointermove', (e) =>
      this.vm.handlePointerMove(e),
    )
    this.dom.canvasContainer.addEventListener('pointerup', (e) =>
      this.vm.handlePointerUp(e),
    )
    this.dom.canvasContainer.addEventListener('pointercancel', (e) =>
      this.vm.handlePointerUp(e),
    )
    this.dom.canvasContainer.addEventListener('wheel', (e) =>
      this.vm.handleWheel(e),
    )
    window.addEventListener('keydown', (e) => this.vm.handleKeyDown(e))
    this.dom.sidePanel.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'extractPalette') this.vm.extractPalette()
    })
  },
  setupBindings() {
    this.textBindings = Array.from(
      document.querySelectorAll('[data-bind-text]'),
    ).map((el) => ({ element: el, property: el.dataset.bindText }))
    this.langBindings = Array.from(
      document.querySelectorAll('[data-lang]'),
    ).map((el) => ({ element: el, key: el.dataset.lang }))
  },
  renderImage(image, transform) {
    if (!image) {
      this.ctx.clearRect(0, 0, this.dom.canvas.width, this.dom.canvas.height)
      return
    }
    this.dom.canvas.width = this.dom.canvasContainer.clientWidth
    this.dom.canvas.height = this.dom.canvasContainer.clientHeight
    this.ctx.save()
    this.ctx.clearRect(0, 0, this.dom.canvas.width, this.dom.canvas.height)
    this.ctx.translate(
      this.dom.canvas.width / 2 + transform.x,
      this.dom.canvas.height / 2 + transform.y,
    )
    this.ctx.scale(transform.scale, transform.scale)
    this.ctx.rotate((transform.rotation * Math.PI) / 180)
    this.ctx.drawImage(image, -image.width / 2, -image.height / 2)
    this.ctx.restore()
  },
  applySettings(settings) {
    this.dom.body.className = `theme-${settings.theme}`
    document.documentElement.lang = settings.lang
    this.langBindings.forEach((b) => {
      b.element.textContent = Services.Localization.t(b.key)
    })
  },
  updateUIState(state) {
    this.dom.canvasContainer.classList.toggle('grabbing', state.isPanning)
    this.dom.canvasContainer.classList.toggle(
      'color-picker-active',
      state.isColorPickerActive,
    )
    this.dom.sidePanel.classList.toggle('hidden', !state.isPanelVisible)
  },
  updateImageInfo(info) {
    const t = Services.Localization.t,
      el = this.textBindings.find((b) => b.property === 'imageInfo').element
    if (info.width > 0) {
      el.innerHTML = `<strong>${t('dimensions')}:</strong> ${info.width}x${info.height}<br><strong>${t('type')}:</strong> ${info.type}`
    } else {
      el.textContent = t('noImage')
    }
  },
  updatePickedColor(color) {
    const el = this.textBindings.find(
      (b) => b.property === 'pickedColorValues',
    ).element
    if (!color) {
      this.dom.colorSwatch.style.backgroundColor = 'transparent'
      el.textContent = 'N/A'
      return
    }
    const hex = `#${[color.r, color.g, color.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
    this.dom.colorSwatch.style.backgroundColor = hex
    el.innerHTML = `HEX: ${hex.toUpperCase()}<br>RGB: ${color.r}, ${color.g}, ${color.b}`
  },
  updateColorPalette(palette) {
    this.dom.paletteGrid.innerHTML = ''
    palette.forEach((color) => {
      const hex = `#${[color.r, color.g, color.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
      const div = document.createElement('div')
      div.className = 'palette-color'
      div.style.backgroundColor = hex
      div.title = hex.toUpperCase()
      div.onclick = () => {
        navigator.clipboard.writeText(hex.toUpperCase()).catch(console.error)
        this.vm.model.pickedColor.set(color)
      }
      this.dom.paletteGrid.appendChild(div)
    })
  },
  toggleSidePanel(show) {
    this.dom.sidePanel.style.display = show ? 'flex' : 'none'
  },
  getColorAt(clientX, clientY) {
    const rect = this.dom.canvas.getBoundingClientRect(),
      x = Math.floor(clientX - rect.left),
      y = Math.floor(clientY - rect.top)
    const pixel = this.ctx.getImageData(x, y, 1, 1).data
    return { r: pixel[0], g: pixel[1], b: pixel[2], a: pixel[3] }
  },
  showMessage(text, duration = 0) {
    this.dom.messageCenter.textContent = text
    this.dom.messageCenter.style.display = 'block'
    if (duration > 0)
      setTimeout(() => {
        this.dom.messageCenter.style.display = 'none'
      }, duration)
  },
}

document.addEventListener('DOMContentLoaded', () => {
  const viewModel = new ViewModel(AppModel, Services, View)
  viewModel.init()
  window.addEventListener('resize', () => {
    viewModel.fitToScreen()
  })
})
