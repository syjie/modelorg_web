import {
  createContext,
  useContext,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import DescriptionText from './DescriptionText'
import { Alert, Button, Collapse, Divider, Steps, Tabs } from 'antd'

import {
  collectLayoutFields,
  getFormLayoutDeviceSettings,
  type FormLayout,
  type FormLayoutDeviceSettings,
  type FormLayoutNode,
  type FormLayoutSection,
  type FormLayoutReference,
} from '../../utils/process/formLayout'

type ReferenceRenderer = (reference: FormLayoutReference, title: string) => ReactNode
const ReferenceContext = createContext<ReferenceRenderer | undefined>(undefined)

interface FormLayoutRendererProps {
  layout: FormLayout | null
  detailFields?: string[]
  fields: string[]
  renderField: (field: string) => ReactNode
  renderReference?: ReferenceRenderer
  empty?: ReactNode
  fallbackClassName?: string
  device?: 'desktop' | 'mobile'
}

export interface FormLayoutRendererHandle {
  locateErrors: () => void
  validateDetails: () => boolean
}

interface LayoutNodeViewProps {
  node: FormLayoutNode
  renderField: (field: string) => ReactNode
  device: 'desktop' | 'mobile'
  settings: FormLayoutDeviceSettings
  errorFields?: string[]
  locateSequence?: number
}

interface LayoutChildrenProps {
  nodes: FormLayoutNode[]
  renderField: (field: string) => ReactNode
  device: 'desktop' | 'mobile'
  settings: FormLayoutDeviceSettings
  errorFields?: string[]
  locateSequence?: number
}

const nodeSpanStyle = (
  node: FormLayoutNode,
  device: 'desktop' | 'mobile',
  settings: FormLayoutDeviceSettings,
): CSSProperties => ({
  gridColumn: `span ${
    device === 'mobile'
      ? Math.max(1, Math.min(settings.columns, node.mobileSpan ?? settings.columns))
      : Math.max(1, Math.min(24, node.span ?? 24))
  }`,
  minWidth: 0,
})

const gridStyle = (settings: FormLayoutDeviceSettings): CSSProperties => ({
  gridTemplateColumns: `repeat(${settings.columns}, minmax(0, 1fr))`,
  gap: settings.gap,
})

const nodeContainsField = (node: FormLayoutNode, field: string): boolean => {
  if (node.type === 'field') return node.field === field
  if (node.type === 'tabs' || node.type === 'steps') {
    return node.sections.some((section) => nodesContainField(section.children, field))
  }
  if (node.type === 'table') {
    return node.columns.some((column) => nodesContainField(column.children, field))
  }
  return nodesContainField(node.children, field)
}

const nodesContainField = (nodes: FormLayoutNode[], field: string): boolean =>
  nodes.some((node) => nodeContainsField(node, field))

function LayoutChildren({
  nodes,
  renderField,
  device,
  settings,
  errorFields = [],
  locateSequence = 0,
}: LayoutChildrenProps) {
  return (
    <>
      {nodes.map((node) => (
        <div data-layout-child={node.id} key={node.id} style={nodeSpanStyle(node, device, settings)}>
          <LayoutNodeView
            node={node}
            renderField={renderField}
            device={device}
            settings={settings}
            errorFields={errorFields}
            locateSequence={locateSequence}
          />
        </div>
      ))}
    </>
  )
}

function SectionSteps({
  sections,
  renderField,
  device,
  settings,
  errorFields = [],
  locateSequence = 0,
}: {
  sections: FormLayoutSection[]
  renderField: (field: string) => ReactNode
  device: 'desktop' | 'mobile'
  settings: FormLayoutDeviceSettings
  errorFields?: string[]
  locateSequence?: number
}) {
  const [active, setActive] = useState(0)
  const current = Math.min(active, Math.max(0, sections.length - 1))
  const errorIndex = sections.findIndex((section) =>
    errorFields.some((field) => nodesContainField(section.children, field)),
  )

  useEffect(() => {
    if (errorIndex >= 0) setActive(errorIndex)
  }, [errorIndex, locateSequence])

  return (
    <div className="form-layout-steps">
      <Steps
        size="small"
        current={current}
        items={sections.map((section) => ({ title: section.title }))}
      />
      {sections.map((section, index) => (
        <div
          key={section.id}
          className="form-layout-step-panel"
          hidden={index !== current}
          style={gridStyle(settings)}
        >
          <LayoutChildren
            nodes={section.children}
            renderField={renderField}
            device={device}
            settings={settings}
            errorFields={errorFields}
            locateSequence={locateSequence}
          />
        </div>
      ))}
      {sections.length > 1 && (
        <div className="form-layout-step-actions">
          <Button size="small" disabled={current === 0} onClick={() => setActive(current - 1)}>
            上一步
          </Button>
          <Button
            size="small"
            disabled={current >= sections.length - 1}
            onClick={() => setActive(current + 1)}
          >
            下一步
          </Button>
        </div>
      )}
    </div>
  )
}

function LayoutNodeView({
  node,
  renderField,
  device,
  settings,
  errorFields = [],
  locateSequence = 0,
}: LayoutNodeViewProps) {
  const renderReference = useContext(ReferenceContext)
  const hasError = errorFields.some((field) => nodeContainsField(node, field))
  const [collapseOpen, setCollapseOpen] = useState(
    node.type === 'collapse' ? node.defaultOpen || hasError : false,
  )
  const [activeTab, setActiveTab] = useState(
    node.type === 'tabs' ? node.sections[0]?.id ?? '' : '',
  )
  const errorTabId = node.type === 'tabs'
    ? node.sections.find((section) =>
        errorFields.some((field) => nodesContainField(section.children, field)),
      )?.id
    : undefined

  useEffect(() => {
    if (node.type === 'collapse' && hasError) setCollapseOpen(true)
  }, [hasError, locateSequence, node.type])

  useEffect(() => {
    if (errorTabId) setActiveTab(errorTabId)
  }, [errorTabId, locateSequence])

  if (node.type === 'field') {
    return <div data-form-field={node.field}>{renderField(node.field)}</div>
  }
  if (node.type === 'grid') {
    return (
      <div className="form-layout-grid" data-layout-node={node.id} style={gridStyle(settings)}>
        <LayoutChildren
          nodes={node.children}
          renderField={renderField}
          device={device}
          settings={settings}
          errorFields={errorFields}
          locateSequence={locateSequence}
        />
      </div>
    )
  }
  if (node.type === 'group') {
    if (node.reference) return renderReference?.(node.reference, node.title) ?? null
    if (node.description !== undefined) return node.noticeStyle === 'info' || node.noticeStyle === 'warning'
      ? <Alert showIcon type={node.noticeStyle} message={<DescriptionText value={node.description} />} />
      : <p style={{ margin: 0, color: '#475569' }}><DescriptionText value={node.description} /></p>
    return (
      <section
        className="form-layout-group"
        data-layout-node={node.id}
        style={gridStyle(settings)}
      >
        {node.groupStyle === 'divider' ? <Divider style={{ gridColumn: '1 / -1' }} /> : <h4>{node.title}</h4>}
        <LayoutChildren
          nodes={node.children}
          renderField={renderField}
          device={device}
          settings={settings}
          errorFields={errorFields}
          locateSequence={locateSequence}
        />
      </section>
    )
  }
  if (node.type === 'collapse') {
    return (
      <div data-layout-node={node.id}>
        <Collapse
          activeKey={collapseOpen ? [node.id] : []}
          onChange={(keys) => {
            const active = Array.isArray(keys) ? keys : [keys]
            setCollapseOpen(active.includes(node.id))
          }}
          items={[{
            key: node.id,
            label: node.title,
            forceRender: true,
            children: (
              <div className="form-layout-children" style={gridStyle(settings)}>
                <LayoutChildren
                  nodes={node.children}
                  renderField={renderField}
                  device={device}
                  settings={settings}
                  errorFields={errorFields}
                  locateSequence={locateSequence}
                />
              </div>
            ),
          }]}
        />
      </div>
    )
  }
  if (node.type === 'tabs') {
    const selected = node.sections.some((section) => section.id === activeTab)
      ? activeTab
      : node.sections[0]?.id ?? ''
    return (
      <div data-layout-node={node.id}>
        <Tabs
          activeKey={selected}
          onChange={setActiveTab}
          items={node.sections.map((section) => ({
            key: section.id,
            label: section.title,
            forceRender: true,
            children: (
              <div className="form-layout-children" style={gridStyle(settings)}>
                <LayoutChildren
                  nodes={section.children}
                  renderField={renderField}
                  device={device}
                  settings={settings}
                  errorFields={errorFields}
                  locateSequence={locateSequence}
                />
              </div>
            ),
          }))}
        />
      </div>
    )
  }
  if (node.type === 'steps') {
    return (
      <SectionSteps
        sections={node.sections}
        renderField={renderField}
        device={device}
        settings={settings}
        errorFields={errorFields}
        locateSequence={locateSequence}
      />
    )
  }
  return (
    <div className="form-layout-table-wrap" data-layout-node={node.id}>
      <table className="form-layout-table">
        <thead>
          <tr>
            {node.columns.map((column) => (
              <th key={column.id} style={{ width: column.width }}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {node.columns.map((column) => (
              <td key={column.id}>
                <div className="form-layout-children" style={gridStyle(settings)}>
                  <LayoutChildren
                    nodes={column.children}
                    renderField={renderField}
                    device={device}
                    settings={settings}
                    errorFields={errorFields}
                    locateSequence={locateSequence}
                  />
                </div>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

const FormLayoutRenderer = forwardRef<
  FormLayoutRendererHandle,
  FormLayoutRendererProps
>(function FormLayoutRenderer({
  layout,
  detailFields = [],
  fields,
  renderField,
  renderReference,
  empty = null,
  fallbackClassName = 'form-grid',
  device,
}, ref) {
  const rootRef = useRef<HTMLDivElement>(null)
  const locateSequenceRef = useRef(0)
  const locateTimerRef = useRef<number | undefined>(undefined)
  const [autoMobile, setAutoMobile] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 768px)').matches,
  )
  const [errorFocus, setErrorFocus] = useState<{
    fields: string[]
    focusField: string
    sequence: number
  } | null>(null)

  const collectErrorFields = useCallback((): string[] => {
    const root = rootRef.current
    if (!root) return []
    return Array.from(new Set(Array.from(root.querySelectorAll('.ant-form-item-has-error, .master-detail-cell-error'))
      .map((invalid) =>
        invalid.closest<HTMLElement>('[data-form-field]')?.dataset.formField,
      )
      .filter((field): field is string => Boolean(field))))
  }, [])

  const locateErrors = useCallback(() => {
    if (locateTimerRef.current !== undefined) {
      window.clearTimeout(locateTimerRef.current)
    }
    locateTimerRef.current = window.setTimeout(() => {
      locateTimerRef.current = undefined
      const fields = collectErrorFields()
      if (fields.length === 0) {
        setErrorFocus(null)
        return
      }
      locateSequenceRef.current += 1
      setErrorFocus({
        fields,
        focusField: fields[0],
        sequence: locateSequenceRef.current,
      })
    }, 0)
  }, [collectErrorFields])
  useImperativeHandle(ref, () => ({
    locateErrors,
    validateDetails: () => {
      if (!rootRef.current?.querySelector('.master-detail-cell-error')) return true
      locateErrors()
      return false
    },
  }), [locateErrors])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(max-width: 768px)')
    const update = () => setAutoMobile(media.matches)
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])

  useEffect(() => () => {
    if (locateTimerRef.current !== undefined) {
      window.clearTimeout(locateTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!errorFocus) return
    const timer = window.setTimeout(() => {
      const host = rootRef.current?.querySelector<HTMLElement>(
        `[data-form-field="${errorFocus.focusField}"]`,
      )
      const target = host?.querySelector('.master-detail-cell-error')?.closest('.master-detail-cell') || host
      target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      target?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), textarea, select, [tabindex]',
      )?.focus?.()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [errorFocus])

  if (!layout) {
    return (
      <div ref={rootRef} className={fallbackClassName}>
        {fields.map((field) => (
          <div key={field} data-form-field={field}>{renderField(field)}</div>
        ))}
        {detailFields.map(field => (
          <div key={field} data-form-field={field} style={{ gridColumn: '1 / -1' }}>{renderField(field)}</div>
        ))}
      </div>
    )
  }

  const placed = new Set(collectLayoutFields(layout))
  const effectiveDevice = device ?? (autoMobile ? 'mobile' : 'desktop')
  const settings = getFormLayoutDeviceSettings(layout, effectiveDevice)
  const rootStyle = {
    ...gridStyle(settings),
    '--form-layout-gap': `${settings.gap}px`,
    '--form-layout-label-width': `${settings.labelWidth}px`,
  } as CSSProperties

  return (
    <ReferenceContext.Provider value={renderReference}><div
      ref={rootRef}
      className="form-layout-root"
      data-device={effectiveDevice}
      data-label-position={settings.labelPosition}
      style={rootStyle}
    >
      {layout.nodes.length === 0 ? empty : (
        <LayoutChildren
          nodes={layout.nodes}
          renderField={renderField}
          device={effectiveDevice}
          settings={settings}
          errorFields={errorFocus?.fields}
          locateSequence={errorFocus?.sequence}
        />
      )}
      {detailFields.filter(field => !placed.has(field)).map(field => (
        <div key={field} data-form-field={field} style={{ gridColumn: '1 / -1' }}>{renderField(field)}</div>
      ))}
    </div></ReferenceContext.Provider>
  )
})

export default FormLayoutRenderer
