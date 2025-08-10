document.addEventListener('DOMContentLoaded', () => {
  // --- 1. State and Constants ---
  const PdfJs = window['pdfjsLib']
  const WORKER_SRC = `/cdn/cdnjs.cloudflare.com/ajax/libs/pdf.js/5.3.93/pdf.worker.min.mjs`
  PdfJs.GlobalWorkerOptions.workerSrc = WORKER_SRC

  let pdfDoc = null
  let pageNum = 1
  let pageRendering = false
  let pageNumPending = null
  let scaleValue = 'page-fit' // Initial scale
  let perPageCrop = new Map() // Store crop values for each page

  // Caching state
  const pageCache = new Map()
  const renderingToCache = new Set()

  const dom = {
    appContainer: document.getElementById('app-container'),
    viewerContainer: document.getElementById('viewer-container'),
    canvas: document.getElementById('pdf-canvas'),
    ctx: document.getElementById('pdf-canvas').getContext('2d'),
    prevBtn: document.getElementById('prev-page-btn'),
    nextBtn: document.getElementById('next-page-btn'),
    pageNumInput: document.getElementById('page-num'),
    pageCountSpan: document.getElementById('page-count'),
    fileInput: document.getElementById('file-input'),
    welcomeScreen: document.getElementById('welcome-screen'),
    loader: document.getElementById('loader'),
    loaderText: document.getElementById('loader-text'),
    outlineContainer: document.getElementById('outline-container'),
    outlineContent: document.getElementById('outline-content'),
    cropControls: document.getElementById('crop-controls'),
    autoCropCurrentBtn: document.getElementById('auto-crop-current-btn'),
    resetCropBtn: document.getElementById('reset-crop-btn'),
    cropSliders: document.querySelectorAll('.crop-slider'),
  }

  // --- 2. Core PDF Rendering & Caching Logic ---

  /**
   * Renders a PDF page to an offscreen canvas, applying crop and scale.
   * @param {number} num The page number to render.
   * @returns {Promise<HTMLCanvasElement>} A promise resolving to the rendered canvas.
   */
  async function renderPageToCanvas(num) {
    const page = await pdfDoc.getPage(num)
    const crop = perPageCrop.get(num) || {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    }

    const unscaledViewport = page.getViewport({ scale: 1 })

    const viewBox = [
      unscaledViewport.width * (crop.left / 100), // x1
      unscaledViewport.height * (crop.bottom / 100), // y1
      unscaledViewport.width * (1 - crop.right / 100), // x2
      unscaledViewport.height * (1 - crop.top / 100), // y2
    ]

    const tempCroppedViewport = page.getViewport({ scale: 1, viewBox })
    const croppedWidth = tempCroppedViewport.width
    const croppedHeight = tempCroppedViewport.height

    const dpr = window.devicePixelRatio || 1
    let scale
    const ratio = 1 // 0.98
    const containerWidth = dom.viewerContainer.clientWidth * ratio
    const containerHeight = dom.viewerContainer.clientHeight * ratio

    if (scaleValue === 'page-fit') {
      scale = Math.min(
        containerWidth / croppedWidth,
        containerHeight / croppedHeight,
      )
    } else if (scaleValue === 'page-width') {
      scale = containerWidth / croppedWidth
    } else if (scaleValue === 'page-actual') {
      scale = 1
    } else {
      scale = parseFloat(scaleValue)
    }

    const viewport = page.getViewport({ scale: scale * dpr, viewBox })
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    canvas.width = viewport.width
    canvas.height = viewport.height
    canvas.style.width = `${viewport.width / dpr}px`
    canvas.style.height = `${viewport.height / dpr}px`

    const renderContext = { canvasContext: ctx, viewport: viewport }
    await page.render(renderContext).promise
    return canvas
  }

  /**
   * Displays a rendered canvas on the main viewer canvas.
   * @param {HTMLCanvasElement} renderedCanvas The pre-rendered canvas to display.
   */
  function displayCanvas(renderedCanvas) {
    dom.canvas.width = renderedCanvas.width
    dom.canvas.height = renderedCanvas.height
    dom.canvas.style.width = renderedCanvas.style.width
    dom.canvas.style.height = renderedCanvas.style.height
    dom.ctx.drawImage(renderedCanvas, 0, 0)
  }

  /**
   * The main function to render a page, utilizing the cache.
   * @param {number} num The page number to display.
   */
  async function renderPage(num) {
    if (pageRendering) {
      pageNumPending = num
      return
    }
    pageRendering = true
    dom.loader.style.display = 'flex'
    dom.loaderText.textContent = `Loading page ${num}...`

    updateCropUI(num)

    try {
      let canvasToDisplay
      if (pageCache.has(num)) {
        canvasToDisplay = pageCache.get(num)
      } else {
        canvasToDisplay = await renderPageToCanvas(num)
        pageCache.set(num, canvasToDisplay)
      }

      displayCanvas(canvasToDisplay)
      updatePageControls()
      dom.pageNumInput.value = num

      preRenderNeighbors(num)
      manageCache(num)
    } catch (err) {
      console.error(`Error rendering page ${num}:`, err)
      alert(`Failed to render page ${num}. The document might be corrupted.`)
    } finally {
      pageRendering = false
      dom.loader.style.display = 'none'

      if (pageNumPending !== null) {
        const pending = pageNumPending
        pageNumPending = null
        renderPage(pending)
      }
    }
  }

  /**
   * Pre-renders neighboring pages to the cache for fast navigation.
   * @param {number} currentNum The currently visible page number.
   */
  function preRenderNeighbors(currentNum) {
    const pagesToPreRender = [currentNum + 1, currentNum - 1, currentNum + 2]
    for (const num of pagesToPreRender) {
      if (num > 0 && num <= pdfDoc.numPages) {
        preRenderPage(num)
      }
    }
  }

  /**
   * Renders a single page to the cache if not already present.
   * @param {number} num Page number to pre-render.
   */
  async function preRenderPage(num) {
    if (pageCache.has(num) || renderingToCache.has(num)) return

    try {
      renderingToCache.add(num)
      const canvas = await renderPageToCanvas(num)
      pageCache.set(num, canvas)
    } catch (err) {
      console.error(`Failed to pre-render page ${num}:`, err)
    } finally {
      renderingToCache.delete(num)
    }
  }

  /**
   * Evicts pages from cache that are far from the current page.
   * @param {number} currentNum The current page number to keep neighbors of.
   */
  function manageCache(currentNum) {
    const pagesToKeep = new Set()
    for (let i = -2; i <= 2; i++) {
      pagesToKeep.add(currentNum + i)
    }
    for (const cachedPageNum of pageCache.keys()) {
      if (!pagesToKeep.has(cachedPageNum)) {
        pageCache.delete(cachedPageNum)
      }
    }
  }

  /** Invalidates and clears the entire page cache. */
  function clearCache() {
    pageCache.clear()
    renderingToCache.clear()
  }

  /** Invalidates cache for a single page. */
  function clearCacheForPage(num) {
    pageCache.delete(num)
  }

  /** Queues a page to be rendered to avoid conflicts. */
  function queueRenderPage(num) {
    if (pageRendering) {
      pageNumPending = num
    } else {
      renderPage(num)
    }
  }

  /** Updates the state of the next/previous page buttons. */
  function updatePageControls() {
    dom.prevBtn.disabled = pageNum <= 1
    dom.nextBtn.disabled = pageNum >= pdfDoc.numPages
  }

  // --- 3. Page Navigation ---
  function onPrevPage() {
    if (pageNum <= 1) return
    pageNum--
    queueRenderPage(pageNum)
  }

  function onNextPage() {
    if (pageNum >= pdfDoc.numPages) return
    pageNum++
    queueRenderPage(pageNum)
  }

  function goToPage(num) {
    if (num >= 1 && num <= pdfDoc.numPages) {
      pageNum = num
      queueRenderPage(pageNum)
    }
  }

  // --- 4. File Loading ---
  async function loadFileBuffer(arrayBuffer) {
    try {
      const loadingTask = PdfJs.getDocument(arrayBuffer)
      pdfDoc = await loadingTask.promise

      dom.pageCountSpan.textContent = pdfDoc.numPages
      dom.pageNumInput.max = pdfDoc.numPages
      pageNum = 1

      dom.welcomeScreen.style.display = 'none'

      clearCache()
      perPageCrop.clear()
      buildOutline()
      renderPage(pageNum)
    } catch (reason) {
      console.error(reason)
      alert('Error loading PDF: ' + reason.message)
      dom.welcomeScreen.style.display = 'flex'
      dom.loader.style.display = 'none'
    }
  }

  // --- 5. UI Toggles & Handlers ---
  function toggleOutline() {
    dom.appContainer.classList.toggle('outline-visible')
    dom.outlineContainer.classList.toggle('visible')
  }

  function toggleCropControls() {
    dom.cropControls.classList.toggle('visible')
  }

  // MODIFIED: New function to handle scale changes from external menus
  function setScale(newScaleValue) {
    scaleValue = newScaleValue
    if (pdfDoc) {
      clearCache()
      renderPage(pageNum)
    }
  }

  // --- 6. Table of Contents (Outline) ---
  async function buildOutline() {
    try {
      const outline = await pdfDoc.getOutline()
      if (!outline || outline.length === 0) {
        dom.outlineContent.innerHTML =
          '<div class="no-outline">No outline found in this document.</div>'
        return
      }
      const ul = document.createElement('ul')
      outline.forEach((item) => buildOutlineItem(item, ul))
      dom.outlineContent.innerHTML = ''
      dom.outlineContent.appendChild(ul)
    } catch (e) {
      console.error('Error building outline:', e)
      dom.outlineContent.innerHTML =
        '<div class="no-outline">Could not load outline.</div>'
    }
  }

  async function buildOutlineItem(item, parentEl) {
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = item.title
    a.title = item.title

    a.onclick = async (e) => {
      e.preventDefault()
      try {
        const dest =
          typeof item.dest === 'string'
            ? await pdfDoc.getDestination(item.dest)
            : item.dest
        const pageIndex = await pdfDoc.getPageIndex(dest[0])
        goToPage(pageIndex + 1)
        if (dom.outlineContainer.classList.contains('visible')) {
          toggleOutline()
        }
      } catch (err) {
        console.error('Error navigating to outline item:', err)
      }
    }

    li.appendChild(a)
    parentEl.appendChild(li)

    if (item.items && item.items.length > 0) {
      const subUl = document.createElement('ul')
      item.items.forEach((subItem) => buildOutlineItem(subItem, subUl))
      li.appendChild(subUl)
    }
  }

  // --- 7. Margin Cropping ---
  function updateCropUI(num) {
    const crop = perPageCrop.get(num) || {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    }
    ;['top', 'right', 'bottom', 'left'].forEach((side) => {
      document.getElementById(`crop-${side}`).value = crop[side]
      document.getElementById(`crop-${side}-value`).textContent =
        `${crop[side]}%`
    })
  }

  function resetCrop() {
    perPageCrop.set(pageNum, { top: 0, right: 0, bottom: 0, left: 0 })
    clearCacheForPage(pageNum)
    queueRenderPage(pageNum)
  }

  async function getUncroppedPageCanvas(num) {
    const page = await pdfDoc.getPage(num)
    const unscaledViewport = page.getViewport({ scale: 1 })
    const analysisScale = 1000 / unscaledViewport.width
    const viewport = page.getViewport({ scale: analysisScale })

    const tempCanvas = document.createElement('canvas')
    const tempCtx = tempCanvas.getContext('2d')
    tempCanvas.width = viewport.width
    tempCanvas.height = viewport.height

    await page.render({ canvasContext: tempCtx, viewport }).promise
    return tempCanvas
  }

  async function analyzePageForCrop(pageNum) {
    const analysisCanvas = await getUncroppedPageCanvas(pageNum)
    const ctx = analysisCanvas.getContext('2d')
    const width = analysisCanvas.width
    const height = analysisCanvas.height
    if (width === 0 || height === 0)
      return { top: 0, right: 0, bottom: 0, left: 0 }
    const imageData = ctx.getImageData(0, 0, width, height)
    const data = imageData.data

    const bgIsWhite = data.length > 3 && data[0] + data[1] + data[2] > 250 * 3
    const threshold = bgIsWhite ? 250 * 3 : 50 * 3
    const isBackground = (i) =>
      bgIsWhite
        ? data[i] + data[i + 1] + data[i + 2] > threshold
        : data[i] + data[i + 1] + data[i + 2] < threshold

    let top = 0,
      bottom = height,
      left = 0,
      right = width

    scan_top: for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (!isBackground((y * width + x) * 4)) {
          top = y
          break scan_top
        }
    scan_bottom: for (let y = height - 1; y >= top; y--)
      for (let x = 0; x < width; x++)
        if (!isBackground((y * width + x) * 4)) {
          bottom = y
          break scan_bottom
        }
    scan_left: for (let x = 0; x < width; x++)
      for (let y = top; y <= bottom; y++)
        if (!isBackground((y * width + x) * 4)) {
          left = x
          break scan_left
        }
    scan_right: for (let x = width - 1; x >= left; x--)
      for (let y = top; y <= bottom; y++)
        if (!isBackground((y * width + x) * 4)) {
          right = x
          break scan_right
        }

    const xMargin = width * 0.01
    const yMargin = height * 0.01

    return {
      top: Math.round((Math.max(0, top - yMargin) / height) * 100),
      bottom: Math.round(
        ((height - Math.min(height, bottom + yMargin)) / height) * 100,
      ),
      left: Math.round((Math.max(0, left - xMargin) / width) * 100),
      right: Math.round(
        ((width - Math.min(width, right + xMargin)) / width) * 100,
      ),
    }
  }

  async function autoCropCurrentPage() {
    if (!pdfDoc) return
    dom.loader.style.display = 'flex'
    dom.loaderText.textContent = `Analyzing page ${pageNum}...`

    try {
      const newCrop = await analyzePageForCrop(pageNum)
      perPageCrop.set(pageNum, newCrop)
      clearCacheForPage(pageNum)
      queueRenderPage(pageNum)
    } catch (err) {
      console.error(`Auto-crop for page ${pageNum} failed:`, err)
      alert(`An error occurred while auto-cropping page ${pageNum}.`)
      dom.loader.style.display = 'none' // Ensure loader hides on error
    }
  }

  // --- 8. Event Listeners & Initial Load ---
  dom.prevBtn.addEventListener('click', onPrevPage)
  dom.nextBtn.addEventListener('click', onNextPage)

  dom.pageNumInput.addEventListener('change', (e) => {
    const num = parseInt(e.target.value, 10)
    goToPage(num)
  })

  dom.fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0]
    if (file) {
      dom.welcomeScreen.style.display = 'none'
      dom.loader.style.display = 'flex'
      dom.loaderText.textContent = 'Loading PDF...'
      file.arrayBuffer().then(loadFileBuffer)
    }
  })

  window.addEventListener('keydown', (e) => {
    if (!pdfDoc || e.target.tagName === 'INPUT') return
    switch (e.key) {
      case 'ArrowLeft':
        onPrevPage()
        break
      case 'ArrowRight':
        onNextPage()
        break
      case 'c':
        toggleCropControls()
        break
      case 't':
        toggleOutline()
        break
    }
  })

  let touchStartX = 0
  dom.viewerContainer.addEventListener(
    'touchstart',
    (e) => {
      touchStartX = e.changedTouches[0].screenX
    },
    { passive: true },
  )
  dom.viewerContainer.addEventListener('touchend', (e) => {
    const touchEndX = e.changedTouches[0].screenX
    const swipeThreshold = 50
    if (touchEndX < touchStartX - swipeThreshold) onNextPage()
    if (touchEndX > touchStartX + swipeThreshold) onPrevPage()
  })

  window.addEventListener('resize', () => {
    if (pdfDoc && (scaleValue === 'page-fit' || scaleValue === 'page-width')) {
      clearCache()
      renderPage(pageNum)
    }
  })

  dom.autoCropCurrentBtn.addEventListener('click', autoCropCurrentPage)
  dom.resetCropBtn.addEventListener('click', resetCrop)

  function handleCropChange() {
    const newCrop = {
      top: parseInt(document.getElementById('crop-top').value, 10),
      right: parseInt(document.getElementById('crop-right').value, 10),
      bottom: parseInt(document.getElementById('crop-bottom').value, 10),
      left: parseInt(document.getElementById('crop-left').value, 10),
    }
    perPageCrop.set(pageNum, newCrop)
    clearCacheForPage(pageNum)
    queueRenderPage(pageNum)
  }

  dom.cropSliders.forEach((slider) => {
    slider.addEventListener('input', (e) => {
      const type = e.target.id.split('-')[1]
      document.getElementById(`crop-${type}-value`).textContent =
        `${e.target.value}%`
    })
    slider.addEventListener('change', handleCropChange)
  })

  // Initial Load Logic
  if (typeof $file !== 'undefined' && typeof $file.read === 'function') {
    dom.loader.style.display = 'flex'
    dom.loaderText.textContent = 'Loading PDF...'
    $file
      .read()
      .then(loadFileBuffer)
      .catch((err) => {
        console.error('Error loading file via $file.read:', err)
        alert('Could not load the provided file.')
        dom.loader.style.display = 'none'
        dom.welcomeScreen.style.display = 'flex'
      })
  } else {
    dom.welcomeScreen.style.display = 'flex'
  }

  // MODIFIED: Integrate with external environment by registering menus
  if (typeof $registerMenus === 'function') {
    const menus = [
      { id: 'toggle-toc', name: '目录', execute: toggleOutline },
      // {
      //   id: 'toggle-crop',
      //   name: '切边',
      //   execute: toggleCropControls,
      // },
      {
        id: 'zoom-fit-page',
        name: '页面%',
        execute: () => setScale('page-fit'),
      },
      {
        id: 'zoom-fit-width',
        name: '宽度%',
        execute: () => setScale('page-width'),
      },
      {
        id: 'zoom-actual',
        name: '实际%',
        execute: () => setScale('page-actual'),
      },
      // {
      //   id: 'zoom-150',
      //   name: '150%',
      //   execute: () => setScale('1.5'),
      // },
      // { id: 'zoom-200', name: '200%', execute: () => setScale('2') },
    ]
    $registerMenus(...menus)
  }
})
