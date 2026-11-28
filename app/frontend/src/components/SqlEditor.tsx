import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { MySQL, sql } from '@codemirror/lang-sql'
import { Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import type { Schema } from '../lib/types'

const appleTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--label)', fontSize: '13.5px', height: '100%' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.7' },
  '.cm-content': { padding: '12px 0', caretColor: 'var(--accent)' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--label-3)', paddingLeft: '8px' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 6px', fontSize: '12px', opacity: '0.7' },
  '.cm-activeLine': { backgroundColor: 'var(--fill-2)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--label-2)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--selection) !important',
  },
  '.cm-matchingBracket': { backgroundColor: 'var(--accent-soft)', outline: 'none' },
  '.cm-placeholder': { color: 'var(--label-3)' },
  '.cm-tooltip': {
    border: 'none',
    borderRadius: '10px',
    backgroundColor: 'var(--surface)',
    boxShadow: 'var(--shadow-pop)',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: '12.5px', padding: '4px' },
  '.cm-tooltip-autocomplete > ul > li': { borderRadius: '6px', padding: '3px 8px !important' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-fill)', color: '#fff' },
  '.cm-completionDetail': { color: 'inherit', opacity: '0.6', fontStyle: 'normal' },
})

const appleHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: 'var(--syn-keyword)', fontWeight: '500' },
  { tag: [t.string, t.special(t.string)], color: 'var(--syn-string)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--syn-number)' },
  { tag: [t.function(t.variableName), t.standard(t.name)], color: 'var(--syn-function)' },
  { tag: [t.typeName, t.standard(t.typeName)], color: 'var(--syn-type)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation, t.bracket], color: 'var(--syn-operator)' },
  { tag: t.special(t.name), color: 'var(--syn-type)' },
])

export type SqlEditorHandle = { insert: (text: string) => void; focus: () => void }

type Props = {
  value: string
  onChange: (v: string) => void
  onRun: () => void
  onDebug: () => void
  schema: Schema | null
}

export const SqlEditor = forwardRef<SqlEditorHandle, Props>(function SqlEditor({ value, onChange, onRun, onDebug, schema }, ref) {
  const cm = useRef<ReactCodeMirrorRef>(null)
  const actions = useRef({ onRun, onDebug })
  useEffect(() => {
    actions.current = { onRun, onDebug }
  }, [onRun, onDebug])

  useImperativeHandle(ref, () => ({
    insert(text: string) {
      const view = cm.current?.view
      if (!view) return
      const { from, to } = view.state.selection.main
      const before = view.state.sliceDoc(Math.max(0, from - 1), from)
      const insert = (before && !/[\s(.,]/.test(before) ? ' ' : '') + text
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } })
      view.focus()
    },
    focus() {
      cm.current?.view?.focus()
    },
  }))

  const extensions = useMemo(() => {
    const sqlSchema = schema ? Object.fromEntries(schema.tables.map((tb) => [tb.name, tb.columns.map((c) => c.name)])) : undefined
    return [
      sql({ dialect: MySQL, schema: sqlSchema, upperCaseKeywords: true }),
      EditorView.lineWrapping,
      Prec.highest(
        keymap.of([
          { key: 'Mod-Shift-Enter', run: () => (actions.current.onDebug(), true) },
          { key: 'Mod-Enter', run: () => (actions.current.onRun(), true) },
        ]),
      ),
    ]
  }, [schema])

  const theme = useMemo(() => [appleTheme, syntaxHighlighting(appleHighlight)], [])

  return (
    <CodeMirror
      ref={cm}
      value={value}
      onChange={onChange}
      theme={theme}
      extensions={extensions}
      placeholder="Paste or write a MySQL query…"
      height="100%"
      className="h-full"
      aria-label="SQL query editor"
      basicSetup={{ foldGutter: false, highlightActiveLine: true, highlightActiveLineGutter: true, searchKeymap: true }}
    />
  )
})

/** Read-only, highlighted SQL block (fixed query). */
export function SqlBlock({ value }: { value: string }) {
  const theme = useMemo(() => [appleTheme, syntaxHighlighting(appleHighlight)], [])
  const extensions = useMemo(() => [sql({ dialect: MySQL }), EditorView.lineWrapping, EditorView.editable.of(false)], [])
  return (
    <CodeMirror
      value={value}
      readOnly
      theme={theme}
      extensions={extensions}
      basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }}
    />
  )
}
