function getStateManager(storage, properties) {
  function save(element, state) {
    element[storage] = Object.fromEntries(
      properties.map((p) => [p, (state ?? element.style)[p]]),
    )
  }
  function load(element) {
    const state = element[storage]
    if (typeof state !== 'object') {
      return
    }
    for (const p in state) {
      element.style[p] = state[p]
    }
  }
  return { save, load }
}

export function withResize(element) {
  const { save, load } = getStateManager('__resize', ['width', 'maxHeight'])

  const resizer = document.createElement('div')
  resizer.style.position = 'sticky'
  resizer.style.bottom = '0'
  resizer.style.height = '0'
  resizer.style.zIndex = 999

  const createCursor = () => {
    const cursor = document.createElement('div')
    cursor.style.position = 'absolute'
    cursor.style.right = '0'
    cursor.style.width = '10px'
    cursor.style.height = '10px'
    cursor.style.zIndex = 999
    cursor.style.cursor = 'se-resize'
    cursor.style.touchAction = 'none'
    return cursor
  }
  const cursor = createCursor()
  cursor.style.top = '-10px'

  const bresizer = createCursor()
  bresizer.style.bottom = '0'

  const cursors = [cursor, bresizer]

  resizer.appendChild(cursor)
  element.appendChild(resizer)
  element.appendChild(bresizer)

  let startX, startY, startWidth, startHeight
  let isTicking = false
  let lastX, lastY

  function updateResize() {
    if (!isTicking) return

    element.style.width = startWidth + lastX - startX + 'px'
    element.style.maxHeight = startHeight + lastY - startY + 'px'
    element.style.setProperty('--max-height', element.style.maxHeight)

    save(element)

    isTicking = false
  }

  function doResize(e) {
    lastX = e.clientX
    lastY = e.clientY

    if (!isTicking) {
      requestAnimationFrame(updateResize)
      isTicking = true
    }
  }

  function stopResize() {
    cursors.forEach((cursor) => {
      cursor.style.cursor = 'pointer'
      cursor.removeEventListener('pointermove', doResize)
      cursor.removeEventListener('pointerup', stopResize)
      cursor.removeEventListener('lostpointercapture', stopResize)
    })
  }

  function initResize(e) {
    e.preventDefault()
    e.stopPropagation()

    startX = e.clientX
    startY = e.clientY
    startWidth = element.offsetWidth
    startHeight = element.offsetHeight

    cursors.forEach((cursor) => {
      if (e.target !== cursor) {
        return
      }
      cursor.setPointerCapture(e.pointerId)

      cursor.addEventListener('pointermove', doResize)
      cursor.addEventListener('pointerup', stopResize)
      cursor.addEventListener('lostpointercapture', stopResize)
    })
  }
  cursors.forEach((cursor) => {
    cursor.addEventListener('pointerdown', initResize)
  })
  load(element)
  return () => {
    cursors.forEach((cursor) => {
      cursor.removeEventListener('pointerdown', initResize)
    })
    stopResize()
    resizer.remove()
    bresizer.remove()
    element.removeAttribute('style')
  }
}
export function withDragMove(element, dragHandle) {
  // Assuming getStateManager is defined elsewhere and works as intended.
  const { save, load } = getStateManager('__resize', [
    'width',
    'maxHeight',
    'top',
    'left',
  ])

  let initialOffsetX = 0
  let initialOffsetY = 0
  let hasMoved = false

  // Store original styles to revert on a simple click without drag
  let originalStyles = {}

  dragHandle.style.cursor = 'move'

  function startDrag(e) {
    e.preventDefault()
    e.stopPropagation()
    hasMoved = false

    // --- The Key to Preventing the Shake ---
    // 1. Get the element's current position relative to the viewport.
    const rect = element.getBoundingClientRect()

    // 2. Calculate the mouse's initial offset from the element's top-left corner.
    initialOffsetX = e.clientX - rect.left
    initialOffsetY = e.clientY - rect.top
    // --- End of Key Section ---

    // Store original styles in case we need to revert
    originalStyles = {
      position: element.style.position,
      left: element.style.left,
      top: element.style.top,
      width: element.style.width,
      height: element.style.height,
      maxHeight: element.style.maxHeight,
    }
    // Prepare the element for smooth dragging by using 'fixed' positioning.
    // This takes it out of the normal document flow.
    element.style.position = 'fixed'
    element.style.left = `${rect.left}px`
    element.style.top = `${rect.top}px`
    // Set width and height explicitly to prevent collapse when position becomes fixed.
    element.style.width = element.style.width || `${rect.width}px`
    element.style.maxHeight = element.style.maxHeight || `${rect.height}px`
    // element.style.maxHeight = 'unset' // Or preserve if needed
    element.style.setProperty('--max-height', element.style.maxHeight)

    document.addEventListener('mousemove', doDrag)
    document.addEventListener('mouseup', stopDrag)
  }

  function doDrag(e) {
    e.preventDefault()
    hasMoved = true

    // Calculate the new top and left based on the current mouse position and the initial offset.
    const newLeft = e.clientX - initialOffsetX
    const newTop = e.clientY - initialOffsetY

    element.style.left = `${newLeft}px`
    element.style.top = `${newTop}px`
  }

  function stopDrag() {
    document.removeEventListener('mousemove', doDrag)
    document.removeEventListener('mouseup', stopDrag)

    if (hasMoved) {
      // If the element was moved, save its new state.
      save(element)
    } else {
      // If it was just a click (no drag), revert to original styles.
      Object.assign(element.style, originalStyles)
    }
  }

  dragHandle.addEventListener('mousedown', startDrag)

  // Load initial saved state if it exists
  load(element)

  // Return a cleanup function to remove all listeners and styles.
  return () => {
    dragHandle.removeEventListener('mousedown', startDrag)
    document.removeEventListener('mousemove', doDrag) // In case of abrupt removal
    document.removeEventListener('mouseup', stopDrag) // In case of abrupt removal
    element.removeAttribute('style') // Or a more gentle style reset if needed
  }
}
