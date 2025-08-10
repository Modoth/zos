// --- ES5 Compatible Polyfills ---
if (typeof window.$registerMenus === 'undefined') {
  window.$registerMenus = function () {
    var m = Array.prototype.slice.call(arguments)
    var b = document.createElement('div')
    b.style.cssText =
      'background:#e9ecef;padding:5px;border-bottom:1px solid #dee2e6;'
    m.forEach(function (i) {
      var n = document.createElement('button')
      n.textContent = i.name
      n.onclick = i.execute
      n.style.marginLeft = '5px'
      b.appendChild(n)
    })
    document.body.insertBefore(b, document.getElementById('app'))
  }
}

if (typeof window.$file === 'undefined') {
  window.$file = {
    _path: '',
    _buffer: null,
    path: function () {
      return Promise.resolve(window.$file._path)
    },
    read: function () {
      return new Promise(function (s, j) {
        var i = document.createElement('input')
        i.type = 'file'
        i.onchange = function (e) {
          var f = e.target.files[0]
          if (f) {
            window.$file._path = f.name
            var r = new FileReader()
            r.onload = function (v) {
              window.$file._buffer = v.target.result
              s(v.target.result)
            }
            r.onerror = function (err) {
              j(err)
            }
            r.readAsArrayBuffer(f)
          } else {
            j(new Error('No file selected.'))
          }
        }
        i.click()
      })
    },
    write: function (d) {
      return new Promise(function (r) {
        var a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([d]))
        a.download = window.$file._path || 'file.bin'
        a.click()
        URL.revokeObjectURL(a.href)
        r()
      })
    },
  }
}

document.addEventListener('DOMContentLoaded', async function () {
  // Replaced all let/const with var, and arrow functions with function()
  var fileBuffer = null,
    dataView = null,
    filePath = '',
    isDirty = false,
    textEncoding = 'ascii'
  var selection = { offset: -1 },
    modifiedOffsets = new Set(),
    searchResults = [],
    currentSearchIndex = -1
  var bytesPerRow = 16,
    activeEditOffset = -1,
    isEditingHex = true,
    activeEditOriginalValue = 0,
    originalValues = new Map()
  var ROW_HEIGHT = 20

  var dom = {
    hexViewContainer: document.getElementById('hex-view-container'),
    scroller: document.getElementById('scroller'),
    content: document.getElementById('content'),
    footerLeft: document.getElementById('status-left'),
    footerRight: document.getElementById('status-right'),
    searchInput: document.getElementById('search-input'),
    searchType: document.getElementById('search-type'),
    searchCaseSensitive: document.getElementById('search-case-sensitive'),
    searchBtn: document.getElementById('search-btn'),
    searchPrevBtn: document.getElementById('search-prev-btn'),
    searchNextBtn: document.getElementById('search-next-btn'),
    searchResultsInfo: document.getElementById('search-results-info'),
    textEncoding: document.getElementById('text-encoding'),
    editorInput: document.getElementById('editor-input'),
  }

  var openFile = function () {
    dom.footerLeft.textContent = 'Awaiting...'
    $file
      .read()
      .then(function (b) {
        return $file.path().then(function (p) {
          fileBuffer = b
          dataView = new DataView(b)
          filePath = p
          isDirty = false
          selection.offset = 0
          modifiedOffsets.clear()
          originalValues.clear()
          searchResults = []
          currentSearchIndex = -1
          handleResize(true)
          renderVisibleRows()
          updateUIState()
          updateFooter()
          dom.searchInput.disabled = false
          dom.searchBtn.disabled = false
        })
      })
      .catch(function (e) {
        if (!fileBuffer) dom.footerLeft.textContent = 'File open cancelled.'
      })
  }

  var saveFile = function () {
    if (!fileBuffer) return
    if (!isDirty) {
      updateUIState('No changes')
      return
    }
    $file
      .write(fileBuffer)
      .then(function () {
        isDirty = false
        modifiedOffsets.clear()
        originalValues.clear()
        updateUIState()
        renderVisibleRows()
      })
      .catch(function (e) {
        updateUIState('Save Error')
      })
  }

  var saveMenu

  var updateUIState = function (m) {
    m = m || null
    isDirty = modifiedOffsets.size > 0
    saveMenu.enabled = isDirty
    if (m) {
      dom.footerLeft.textContent = m
    } else if (filePath) {
      dom.footerLeft.innerHTML = ''
        .concat(filePath, ' (')
        .concat(isDirty ? 'Unsaved' : 'Saved', ') ')
        .concat(isDirty ? '<span id="dirty-indicator">*</span>' : '')
    }
    updateSearchNavButtons()
  }
  var updateFooter = function () {
    if (selection.offset === -1 || !dataView) {
      dom.footerRight.textContent = 'Offset: - | Value: -'
      return
    }
    var o = selection.offset,
      v = dataView.getUint8(o)
    dom.footerRight.textContent = 'Offset: 0x'
      .concat(o.toString(16).toUpperCase().padStart(8, '0'), ' | Value: 0x')
      .concat(v.toString(16).toUpperCase().padStart(2, '0'))
  }
  var calculateBytesPerRow = function () {
    var s = 60
    var w = dom.hexViewContainer.clientWidth - s
    if (w < 100) return 4
    var c = 9,
      o = c * 9,
      h = c * 3,
      a = c * 1,
      p = 30
    var v = w - o - p
    var b = h + a
    return Math.max(4, Math.floor(v / b))
  }

  var debounce = function (f, d) {
    var t
    return function () {
      var context = this,
        args = arguments
      clearTimeout(t)
      t = setTimeout(function () {
        f.apply(context, args)
      }, d)
    }
  }

  var handleResize = function (isInitial) {
    isInitial = isInitial || false
    var n = calculateBytesPerRow()
    if (isInitial || n !== bytesPerRow) {
      bytesPerRow = n
      if (fileBuffer) renderVisibleRows()
    }
  }

  var handleEncodingChange = function (e) {
    deactivateEditor()
    textEncoding = e.target.value
    if (fileBuffer) renderVisibleRows()
  }

  var activateEditor = function (offset, isHex, initialValue) {
    initialValue = initialValue || ''
    if (offset < 0 || offset >= fileBuffer.byteLength) return
    isEditingHex = isHex
    selection.offset = offset
    activeEditOffset = offset
    activeEditOriginalValue = dataView.getUint8(offset)
    var s = '[data-offset="'
      .concat(offset, '"].')
      .concat(isHex ? 'byte' : 'char')
    var t = dom.content.querySelector(s)
    if (!t) {
      var r = Math.floor(offset / bytesPerRow)
      dom.hexViewContainer.scrollTop =
        r * ROW_HEIGHT - dom.hexViewContainer.clientHeight / 2
      setTimeout(function () {
        activateEditor(offset, isHex, initialValue)
      }, 50)
      return
    }
    renderVisibleRows()
    var c = t.getBoundingClientRect()
    dom.editorInput.style.display = 'block'
    dom.editorInput.style.top = ''.concat(c.top, 'px')
    dom.editorInput.style.left = ''.concat(c.left, 'px')
    dom.editorInput.style.width = ''.concat(c.width, 'px')
    dom.editorInput.maxLength = isHex ? 2 : 1
    dom.editorInput.value = initialValue
    if (isHex) {
      dom.editorInput.placeholder = activeEditOriginalValue
        .toString(16)
        .toUpperCase()
        .padStart(2, '0')
    } else {
      dom.editorInput.placeholder =
        activeEditOriginalValue >= 32 && activeEditOriginalValue <= 126
          ? String.fromCharCode(activeEditOriginalValue)
          : '.'
    }
    dom.editorInput.focus()
    updateFooter()
  }

  var deactivateEditor = function () {
    if (activeEditOffset === -1) return
    activeEditOffset = -1
    dom.editorInput.style.display = 'none'
    renderVisibleRows()
    updateFooter()
  }

  var handleEditorInput = function (e) {
    var o = activeEditOffset
    if (o === -1) return

    var v = e.target.value,
      n = -1
    if (isEditingHex) {
      v = v.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
      if (v.length > 0) n = parseInt(v, 16)
    } else {
      if (v.length > 0) n = v.charCodeAt(0)
    }
    e.target.value = v

    if (v.length === 0) {
      if (isHex) {
        dom.editorInput.placeholder = activeEditOriginalValue
          .toString(16)
          .toUpperCase()
          .padStart(2, '0')
      } else {
        dom.editorInput.placeholder =
          activeEditOriginalValue >= 32 && activeEditOriginalValue <= 126
            ? String.fromCharCode(activeEditOriginalValue)
            : '.'
      }
    }

    var valueToSet =
      n !== -1 && n >= 0 && n <= 255 ? n : activeEditOriginalValue

    if (dataView.getUint8(o) !== valueToSet) {
      if (!modifiedOffsets.has(o)) {
        originalValues.set(o, dataView.getUint8(o))
      }
      dataView.setUint8(o, valueToSet)
      modifiedOffsets.add(o)

      var b = dom.content.querySelector('.byte[data-offset="'.concat(o, '"]')),
        c = dom.content.querySelector('.char[data-offset="'.concat(o, '"]'))
      if (b)
        b.textContent = valueToSet.toString(16).toUpperCase().padStart(2, '0')
      if (c)
        c.textContent =
          valueToSet >= 32 && valueToSet <= 126
            ? String.fromCharCode(valueToSet)
            : '.'
    }

    updateUIState()
    updateFooter()

    if ((isEditingHex && v.length === 2) || (!isEditingHex && v.length === 1)) {
      var nextOffset = o + 1
      if (nextOffset < fileBuffer.byteLength) {
        activateEditor(nextOffset, isEditingHex)
        selection.offset = nextOffset
        renderVisibleRows()
        updateFooter()
      }
    }
  }

  var handleEditorKeyDown = function (e) {
    var o = activeEditOffset
    var n = o,
      s = true
    switch (e.key) {
      case 'Tab':
        n = e.shiftKey ? o - 1 : o + 1
        break
      case 'ArrowRight':
        n = o + 1
        break
      case 'ArrowLeft':
        n = o - 1
        break
      case 'ArrowUp':
        n = o - bytesPerRow
        break
      case 'ArrowDown':
        n = o + bytesPerRow
        break
      case 'Backspace':
        if (dom.editorInput.value === '') {
          n = o - 1
        } else {
          s = false
        }
        break
      case 'Enter':
      case 'Escape':
        deactivateEditor()
        s = false
        break
      default:
        s = false
        break
    }
    if (s) {
      e.preventDefault()
      activateEditor(n, isEditingHex)
    }
  }

  var renderVisibleRows = function () {
    if (!fileBuffer) {
      dom.scroller.style.height = '0px'
      dom.content.innerHTML = ''
      return
    }
    var t = Math.ceil(fileBuffer.byteLength / bytesPerRow)
    dom.scroller.style.height = ''.concat(t * ROW_HEIGHT, 'px')
    var s = dom.hexViewContainer.scrollTop,
      h = dom.hexViewContainer.clientHeight,
      f = Math.floor(s / ROW_HEIGHT),
      n = Math.ceil(h / ROW_HEIGHT),
      l = f + n + 2
    dom.content.style.transform = 'translateY('.concat(f * ROW_HEIGHT, 'px)')
    var m = ''
    for (var i = f; i < l && i * bytesPerRow < fileBuffer.byteLength; i++)
      m += createRowHtml(i * bytesPerRow)
    dom.content.innerHTML = m
  }

  var createRowHtml = function (startOffset) {
    var h = '',
      t = ''
    for (var i = 0; i < bytesPerRow; i++) {
      var c = startOffset + i
      if (c < fileBuffer.byteLength) {
        var b = dataView.getUint8(c)
        var s = ''
          .concat(c === selection.offset ? 'selected' : '', ' ')
          .concat(modifiedOffsets.has(c) ? 'modified' : '', ' ')
          .concat(searchResults.includes(c) ? 'search-hit' : '', ' ')
          .concat(c === activeEditOffset ? 'editing' : '')
        h += '<span class="byte '
          .concat(s, '" data-offset="')
          .concat(c, '">')
          .concat(b.toString(16).toUpperCase().padStart(2, '0'), '</span>')
        if (textEncoding === 'ascii') {
          var a =
            b >= 32 && b <= 126
              ? String.fromCharCode(b).replace(/</g, '<')
              : '.'
          t += '<span class="char '
            .concat(s, '" data-offset="')
            .concat(c, '">')
            .concat(a, '</span>')
        }
      } else {
        h += '<span class="byte empty"></span>'
        if (textEncoding === 'ascii') t += '<span class="char empty"></span>'
      }
    }
    if (textEncoding !== 'ascii') {
      try {
        var r = fileBuffer.slice(startOffset, startOffset + bytesPerRow),
          d = new TextDecoder(textEncoding, { fatal: false })
        t = '<span class="decoded-text">'.concat(
          d.decode(r).replace(/</g, '<'),
          '</span>',
        )
      } catch (e) {
        t = '<span class="decoded-text" style="color:red">Decode Err</span>'
      }
    }
    var o = startOffset.toString(16).toUpperCase().padStart(8, '0')
    return '<div class="row" data-offset="'
      .concat(startOffset, '"><span class="offset">')
      .concat(o, '</span><div class="hex-bytes">')
      .concat(h, '</div><div class="text-chars">')
      .concat(t, '</div></div>')
  }

  var handleContentClick = function (e) {
    var t = e.target
    var h = t.classList.contains('byte'),
      c = t.classList.contains('char') && textEncoding === 'ascii'
    if (h || c) {
      if (t.classList.contains('empty')) return
      var o = parseInt(t.dataset.offset, 10)
      if (!isNaN(o)) {
        if (selection.offset === o && activeEditOffset === -1) {
          activateEditor(o, h)
        } else {
          deactivateEditor()
        }
        selection.offset = o
        renderVisibleRows()
        updateFooter()
      }
    }
  }

  var handleGlobalKeyDown = function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (activeEditOffset !== -1) return
    if (selection.offset === -1) return

    if (e.key === 'Backspace') {
      e.preventDefault()
      if (modifiedOffsets.has(selection.offset)) {
        var originalByte = originalValues.get(selection.offset)
        dataView.setUint8(selection.offset, originalByte)
        modifiedOffsets.delete(selection.offset)
        originalValues.delete(selection.offset)
        renderVisibleRows()
        updateUIState()
        updateFooter()
      }
      return
    }

    if (e.key.length === 1) {
      var isHexChar = /[0-9a-fA-F]/.test(e.key)
      var isAsciiChar =
        textEncoding === 'ascii' &&
        e.key.charCodeAt(0) >= 32 &&
        e.key.charCodeAt(0) <= 126
      if (isHexChar) {
        e.preventDefault()
        activateEditor(selection.offset, true, e.key.toUpperCase())
      } else if (isAsciiChar) {
        e.preventDefault()
        activateEditor(selection.offset, false, e.key)
      }
    }
  }

  var performSearch = function () {
    if (!fileBuffer) return
    var t = dom.searchInput.value
    if (!t) {
      searchResults = []
      currentSearchIndex = -1
      updateSearchUI()
      renderVisibleRows()
      return
    }
    var y = dom.searchType.value,
      c = dom.searchCaseSensitive.checked
    updateUIState('Searching...')
    setTimeout(function () {
      try {
        var n
        if (y === 'hex') {
          var z = t.replace(/[^0-9a-fA-F]/g, '')
          if (z.length % 2 !== 0) throw new Error('Invalid hex length.')
          n = []
          for (var i = 0; i < z.length; i += 2)
            n.push(parseInt(z.substring(i, i + 2), 16))
        } else {
          n = new TextEncoder().encode(c ? t : t.toLowerCase())
        }
        var h = new Uint8Array(fileBuffer)
        searchResults = []
        for (var i = 0; i <= h.length - n.length; i++) {
          var f = true
          for (var j = 0; j < n.length; j++) {
            var b =
              c || y === 'hex'
                ? h[i + j]
                : String.fromCharCode(h[i + j])
                    .toLowerCase()
                    .charCodeAt(0)
            if (b !== n[j]) {
              f = false
              break
            }
          }
          if (f) {
            for (var k = 0; k < n.length; k++) searchResults.push(i + k)
            i += n.length - 1
          }
        }
        if (searchResults.length > 0) {
          currentSearchIndex = 0
          goToSearchResult(0)
        } else {
          currentSearchIndex = -1
          updateUIState('No matches found.')
        }
      } catch (e) {
        updateUIState('Search Error: '.concat(e.message))
        searchResults = []
        currentSearchIndex = -1
      } finally {
        updateSearchUI()
      }
    }, 10)
  }
  var updateSearchUI = function () {
    if (searchResults.length > 0)
      dom.searchResultsInfo.textContent = ''
        .concat(currentSearchIndex + 1, '/')
        .concat(searchResults.length)
    else dom.searchResultsInfo.textContent = '0/0'
    updateSearchNavButtons()
    renderVisibleRows()
  }
  var updateSearchNavButtons = function () {
    dom.searchNextBtn.disabled = searchResults.length < 2
    dom.searchPrevBtn.disabled = searchResults.length < 2
  }
  var goToSearchResult = function (i) {
    if (i < 0 || i >= searchResults.length) return
    currentSearchIndex = i
    var o = searchResults[i]
    selection.offset = o
    var r = Math.floor(o / bytesPerRow)
    dom.hexViewContainer.scrollTop =
      r * ROW_HEIGHT - dom.hexViewContainer.clientHeight / 2 + ROW_HEIGHT / 2
    updateFooter()
    updateSearchUI()
    updateUIState()
  }

  window.addEventListener('resize', debounce(handleResize, 150))
  dom.hexViewContainer.addEventListener('keydown', handleGlobalKeyDown)
  dom.hexViewContainer.addEventListener('scroll', function () {
    deactivateEditor()
    renderVisibleRows()
  })
  dom.content.addEventListener('click', handleContentClick)
  dom.textEncoding.addEventListener('change', handleEncodingChange)
  dom.editorInput.addEventListener('input', handleEditorInput)
  dom.editorInput.addEventListener('keydown', handleEditorKeyDown)
  // dom.editorInput.addEventListener('blur', deactivateEditor)
  dom.searchBtn.addEventListener('click', performSearch)
  dom.searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') performSearch()
  })
  dom.searchNextBtn.addEventListener('click', function () {
    if (searchResults.length > 0)
      goToSearchResult((currentSearchIndex + 1) % searchResults.length)
  })
  dom.searchPrevBtn.addEventListener('click', function () {
    if (searchResults.length > 0)
      goToSearchResult(
        (currentSearchIndex - 1 + searchResults.length) % searchResults.length,
      )
  })

  saveMenu = (
    await $registerMenus({ id: 'save', name: '保存', execute: saveFile })
  )[0]
  handleResize(true)
  openFile()
})
