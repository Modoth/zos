import { EditorState, StateField, StateEffect } from '@codemirror/state'
import { EditorView, Decoration } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { RangeSetBuilder } from '@codemirror/rangeset'

const filePathMark = Decoration.mark({ class: 'cm-filePathHighlight' })

const fileNodeNames = new Set(['AttributeValue', 'String'])
export function filePathHighlight(onclick) {
  function buildFilePathDecorations(state) {
    const builder = new RangeSetBuilder()
    const doc = state.doc
    const tree = syntaxTree(state)

    if (tree.length > 0) {
      tree.iterate({
        from: 0,
        to: doc.length,
        enter: (nodeRef) => {
          const { from, to, type: nodeType } = nodeRef
          const nodeName = nodeType.name
          if (fileNodeNames.has(nodeName)) {
            const text = doc.sliceString(from, to)
            if (text.match(/\s/) || !text.match(/(?!^)\.\w{1,8}('|")*$/)) {
              return
            }
            builder.add(from, to, filePathMark)
          }
        },
      })
    }
    return builder.finish()
  }

  const filePathHighlightField = StateField.define({
    create(state) {
      return buildFilePathDecorations(state)
    },

    update(decorations, tr) {
      if (
        tr.docChanged ||
        tr.effects.some((e) => e.is(forceFilePathHighlightScan))
      ) {
        return buildFilePathDecorations(tr.state)
      }

      return decorations.map(tr.changes)
    },

    provide: (f) => EditorView.decorations.from(f),
  })

  function handleEditorClick(view, event, onFileLinkClick) {
    if (
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      !event.metaKey ||
      event.shiftKey
    ) {
      return false
    }

    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (pos === null) {
      return false
    }

    let clickedLinkText = null

    const decorations = view.state.field(filePathHighlightField, false)
    if (decorations) {
      decorations.between(pos, pos, (from, to, deco) => {
        if (deco.spec.class === 'cm-filePathHighlight') {
          clickedLinkText = view.state.doc.sliceString(from, to)
          return false
        }
      })
    }

    if (clickedLinkText) {
      event.preventDefault()
      event.stopPropagation()
      onFileLinkClick(clickedLinkText)
      return true
    }

    return false
  }

  const forceFilePathHighlightScan = StateEffect.define()

  const filePathHighlightUpdater = EditorView.updateListener.of((update) => {
    if (
      update.viewportChanged ||
      update.docChanged ||
      update.transactions.some((tr) => tr.syntaxTreeChanged)
    ) {
      update.view.dispatch({
        effects: forceFilePathHighlightScan.of(null),
      })
    }
  })

  function onFilePathClick(onclick) {
    return EditorView.domEventHandlers({
      mousedown: (event, view) => {
        const handled = handleEditorClick(view, event, (link) => {
          onclick(link)
        })
        if (handled) {
          return true
        }
        return false
      },
    })
  }

  if (onclick) {
    return [
      filePathHighlightField,
      filePathHighlightUpdater,
      onFilePathClick(onclick),
    ]
  }

  return [filePathHighlightField, filePathHighlightUpdater]
}
