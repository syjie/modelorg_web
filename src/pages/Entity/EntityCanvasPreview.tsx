import { fetchDraftOrganizationFieldOptions } from '../../api/organizationFields'
import LookupLiveReference from '../../components/fields/LookupLiveReference'
import useLookupProtection from '../../hooks/useLookupProtection'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, App, Button, Form, Input, Select, Space, Typography } from 'antd'
import type { EntityDraft } from '../../api/entityDraft'
import { fetchDraftCandidates, simulateEntityDraft } from '../../api/entityDraft'
import type { EntityFieldDTO, EntityFieldOption, MasterDetailChange } from '../../api/entity'
import FieldFormItem from '../../components/fields/FieldFormItem'
import { isComputedField } from '../../components/fields/types'
import FormLayoutRenderer, { type FormLayoutRendererHandle } from '../../components/forms/FormLayoutRenderer'
import MasterDetailEditor from '../../components/entity/MasterDetailEditor'
import { evaluateFormulas, useRuntimeRules } from '../../hooks/useRuntimeRules'
import { baseFieldStates, applyLookupWriteback, lookupRecordsOf } from '../../utils/rules/evaluate'
import { canvasLayout } from '../../utils/entityCanvasLayout'
import { RECORD_SYSTEM_CODES, recordSystemField, systemFieldText } from '../../utils/recordSystemFields'
import { errorMessage } from '../../utils/error'
import { entityInitialValues } from '../../utils/entityDefaults'
import { fetchUserList, type UserDTO } from '../../api/system'
import { useAuthStore } from '../../store/auth'
import { evaluateFormula, formulaFieldType } from '../../utils/formula'
import { addDecimalText, compareDecimalText, decimalText } from '../../utils/decimal'
import { snapshotBusinessClock } from '../../utils/businessClock'

/** 草稿试填仅更新本次表单值，使用共享字段及规则渲染器。 */
export default function EntityCanvasPreview({ draft, saved, device }: {
  draft: EntityDraft
  saved: boolean
  device: 'desktop' | 'mobile'
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [resetKey, setResetKey] = useState(0)
  const protectLookup = useLookupProtection(resetKey)
  const layoutRef = useRef<FormLayoutRendererHandle>(null)
  const design = draft.design_json
  const fields = useMemo(() => design.fields.filter(field => field.status === 1), [design.fields])
  const [options, setOptions] = useState<Record<number, EntityFieldOption[]>>({})
  const [hasMore, setHasMore] = useState<Record<number, boolean>>({})
  const searchPage = useRef<Record<number, { keyword: string; page: number }>>({})
  const requests = useRef<Record<number, number>>({})
  const [formChange, setFormChange] = useState(0)
  const [detailChanges, setDetailChanges] = useState<Record<number, MasterDetailChange>>({})
  const [simulationError, setSimulationError] = useState('')
  const [checking, setChecking] = useState(false)
  const checkSequence = useRef(0)
  const fixedTime = useRef<string>()
  const trialClock = useRef(snapshotBusinessClock())
  const [searching, setSearching] = useState<Record<number, boolean>>({})
  const manager = useAuthStore(state => state.user)
  const [identities, setIdentities] = useState<UserDTO[]>([])
  const [identityUID, setIdentityUID] = useState<number>()
  const [identityPolicy, setIdentityPolicy] = useState<Record<string, 'hidden' | 'read' | 'edit'>>()
  const [detailAccess, setDetailAccess] = useState<Record<number, Record<string, 'hidden' | 'read' | 'edit'>>>({})
  const [detailCanCreate, setDetailCanCreate] = useState<Record<number, boolean>>({})
  const [canCreate, setCanCreate] = useState(true)
  const selectedIdentity = identities.find(identity => identity.id === identityUID)
  const user = selectedIdentity ? { uid: selectedIdentity.id, username: selectedIdentity.username, nickname: selectedIdentity.nickname,
    dept_id: selectedIdentity.dept_id, is_super: selectedIdentity.is_super } : manager
  const initial = useMemo(() => Object.fromEntries(Object.entries(entityInitialValues(fields, user, trialClock.current.now)).filter(([code]) => !identityPolicy || identityPolicy[code] === 'edit')), [fields, identityUID, manager, identities, identityPolicy])
  const base = useMemo(() => baseFieldStates(fields, identityPolicy && Object.fromEntries(Object.entries(identityPolicy).map(([code, access]) =>
    [code, access === 'edit' ? 'E' : access === 'read' ? 'R' : 'H']))), [fields, identityPolicy])
  const identityReady = identityUID === undefined || !!identityPolicy
  const identityGeneration = useRef(0)
  async function chooseIdentity(uid: number | undefined) {
    const generation = ++identityGeneration.current
    checkSequence.current++
    for (const field of fields) requests.current[field.id] = (requests.current[field.id] || 0) + 1
    setOptions({}); setDetailChanges({}); setResetKey(key => key + 1); setSimulationError('')
    fixedTime.current = undefined
    form.resetFields()
    setIdentityUID(uid); setIdentityPolicy(undefined); setDetailAccess({}); setDetailCanCreate({}); setCanCreate(uid === undefined)
    if (uid === undefined) return
    try {
      const result = await simulateEntityDraft(draft, {}, [], undefined, uid, true)
      if (generation !== identityGeneration.current) return
      setIdentityPolicy(result.field_access)
      setDetailAccess(result.detail_field_access || {}); setDetailCanCreate(result.detail_can_create || {})
      setCanCreate(result.can_create)
    } catch (error) {
      if (generation === identityGeneration.current) setSimulationError(errorMessage(error, '身份权限加载失败'))
    }
  }
  const formulas = useMemo(() => fields.flatMap(field => field.formula_json?.expression
    ? [{ target: field.field, config: field.formula_json }] : []), [fields])
  const records = useMemo(() => lookupRecordsOf(options, fields), [options, fields])
  const state = useRuntimeRules(form, {
    fields, baseStates: base, rules: design.rules || [], formulas, lookupRecords: records,
    triggers: ['page_load', 'field_change', 'submit'], initialValues: initial, resetKey: String(identityUID ?? 'manager'), active: identityReady && canCreate,
  })
  useEffect(() => {
    if (identityReady && canCreate) form.setFieldsValue(Object.fromEntries(Object.entries(initial).filter(([code]) => !identityPolicy || identityPolicy[code] === "edit")))
  }, [form, initial, identityReady, identityPolicy, canCreate])

  const search = async (field: EntityFieldDTO, keyword: string, pageNo = 1) => {
    const relation = design.relations.find(item => item.field_id === field.id)
    if (!relation || !saved || !identityReady || !canCreate || identityPolicy?.[field.field] === "hidden") return
    const ticket = (requests.current[field.id] || 0) + 1
    requests.current[field.id] = ticket
    setSearching(current => ({ ...current, [field.id]: true }))
    try {
      const page = await fetchDraftCandidates(draft, relation.id, keyword, pageNo, undefined, identityUID)
      if (requests.current[field.id] !== ticket) return
      searchPage.current[field.id] = { keyword, page: pageNo }
      setHasMore(current => ({ ...current, [field.id]: pageNo * 50 < page.records.total }))
      setOptions(current => ({ ...current, [field.id]: [...(pageNo === 1 ? [] : current[field.id] || []), ...page.records.list.map(row => ({
        value: String(row.id),
        label: [row[page.title_field], ...(relation.display_fields_json || []).map(code => row[code])]
          .filter(value => value !== undefined && value !== null && value !== '').join(' · ') || '#' + row.id,
        record: row,
      }))] }))
    } catch (error) {
      if (requests.current[field.id] === ticket) message.error(errorMessage(error, '候选加载失败'))
    } finally {
      if (requests.current[field.id] === ticket) setSearching(current => ({ ...current, [field.id]: false }))
    }
  }

  useEffect(() => {
    if (!saved || !identityReady || !canCreate) return
    fields.filter(field => field.type === 'lookup').forEach(field => { void search(field, '') })
    for (const field of fields.filter(field => ['member', 'department'].includes(field.type) && field.props_json?.designer_component === field.type && identityPolicy?.[field.field] !== 'hidden')) {
      const sequence = (requests.current[field.id] || 0) + 1
      requests.current[field.id] = sequence
      void fetchDraftOrganizationFieldOptions(draft, field.id, identityUID).then(result => {
        if (requests.current[field.id] === sequence) setOptions(current => ({ ...current, [field.id]: result }))
      }, error => { if (requests.current[field.id] === sequence) message.error(errorMessage(error, '组织候选加载失败')) })
    }
  // Each preview starts with the persisted draft revision.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.revision, saved, identityUID, identityReady, canCreate])

  const check = async (showErrors: boolean) => {
    if (!identityReady || !canCreate) return
    if (showErrors) {
      try {
        await form.validateFields()
        if (layoutRef.current?.validateDetails() === false) return
      } catch { layoutRef.current?.locateErrors(); return }
    }
    if (!saved) {
      if (showErrors) message.success('试填字段校验通过')
      return
    }
    const ticket = ++checkSequence.current
    if (showErrors) setChecking(true)
    try {
      const values = Object.fromEntries(Object.entries(form.getFieldsValue(true)).filter(([key]) => {
        const field = fields.find(item => item.field === key)
        return key === 'title' && (!identityPolicy || identityPolicy.title === 'edit') || (field && (!identityPolicy || identityPolicy[key] === 'edit') && !isComputedField(field) && !['serial', 'attachment', 'masterDetail'].includes(field.type))
      }))
      const result = await simulateEntityDraft(draft, values, Object.values(detailChanges), fixedTime.current, identityUID)
      if (ticket !== checkSequence.current) return
      fixedTime.current = result.fixed_time
      form.setFieldsValue(Object.fromEntries(fields.filter(isComputedField).map(field => [field.field, result.values[field.field]])))
      setSimulationError('')
      if (showErrors) {
        form.setFields(result.validation.issues.filter(issue => issue.field).map(issue => ({ name: issue.field!, errors: [issue.message] })))
        if (!result.validation.valid) layoutRef.current?.locateErrors()
        else message.success('服务端试填校验通过')
      }
    } catch (error) {
      if (ticket === checkSequence.current) setSimulationError(errorMessage(error, '试填检查失败'))
    } finally {
      if (ticket === checkSequence.current) setChecking(false)
    }
  }
  useEffect(() => {
    const evaluated: Record<string, unknown> = {}
    if (identityUID !== undefined) {
      if (!saved || !identityReady || !canCreate) return
      const timer = window.setTimeout(() => void check(false), 300)
      return () => window.clearTimeout(timer)
    }
    for (const field of fields) {
      const aggregate = field.props_json?.aggregate
      if (!aggregate || typeof aggregate !== 'object') continue
      const parentField = fields.find(item => item.field === aggregate.relation_field)
      const owner = design.owned_subtables?.find(item => item.field_id === parentField?.id)
      const relation = design.relations.find(item => item.field_id === parentField?.id)
      if (!owner || !relation) continue
      const childFields = owner.design.fields
      const rows = detailChanges[relation.id]?.rows || []
      const values = rows.filter(row => row.op === 'create').map(row => evaluateFormulas(
        { ...entityInitialValues(childFields, user, trialClock.current.now), ...row.fields },
        childFields.flatMap(column => column.formula_json?.expression ? [{ target: column.field, config: column.formula_json }] : []),
        Object.fromEntries(childFields.map(column => [column.field, formulaFieldType(column.type)])), {}, trialClock.current.now, trialClock.current.location,
      ))
      const present = values.map(row => row[aggregate.source_field]).filter(value => value != null && value !== '')
      if (aggregate.function === 'count') {
        evaluated[field.field] = aggregate.source_field ? present.length : values.length
        continue
      }
      const numbers = present.map(decimalText).filter((value): value is string => value !== undefined)
      const sum = numbers.reduce((total, value) => addDecimalText(total, value) || total, '0')
      if (aggregate.function === 'sum') evaluated[field.field] = sum
      else if (numbers.length === 0) evaluated[field.field] = undefined
      else if (aggregate.function === 'avg') {
        try {
          evaluated[field.field] = evaluateFormula({ expression: 'total / count', result_type: 'number', scale: field.props_json?.scale ?? 2 },
            { values: { total: sum, count: numbers.length } }).value
        } catch { evaluated[field.field] = undefined }
      } else {
        evaluated[field.field] = numbers.reduce((best, value) => {
          const compared = compareDecimalText(value, best)
          return compared !== null && (aggregate.function === 'max' ? compared > 0 : compared < 0) ? value : best
        })
      }
    }
    if (Object.keys(evaluated).length) form.setFieldsValue(evaluated)
    if (!saved || !identityReady || !canCreate) return
    const timer = window.setTimeout(() => void check(false), 300)
    return () => window.clearTimeout(timer)
  // The aggregate is recalculated for each change of draft detail rows.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailChanges, saved, formChange, identityUID, identityReady, canCreate])

  return <div style={{ maxWidth: device === 'mobile' ? 390 : 920, margin: 'auto' }}>
    <Space wrap style={{ marginBottom: 16 }}>
      <Typography.Text>试填身份</Typography.Text>
      <Select allowClear showSearch optionFilterProp="label" placeholder="当前管理员" style={{ minWidth: 200 }}
        value={identityUID} disabled={!saved} options={identities.map(identity => ({ value: identity.id, label: identity.nickname + '（' + identity.username + '）' }))}
        onOpenChange={open => {
          if (open && identities.length === 0) void fetchUserList({ status: 1, limit: 200 }).then(result => setIdentities(result.list), error => message.error(errorMessage(error, '加载试填身份失败')))
        }} onChange={uid => void chooseIdentity(uid)} />
    </Space>
    {(!identityReady || !canCreate) && <Alert showIcon type="warning" message={simulationError || (identityReady ? '该身份没有新增或查看权限' : '正在检查身份权限')} />}
    {identityReady && <Form form={form} disabled={!canCreate} layout="vertical" initialValues={initial} onValuesChange={() => setFormChange(count => count + 1)} onFinishFailed={() => layoutRef.current?.locateErrors()}>
      <FormLayoutRenderer ref={layoutRef} layout={canvasLayout(design)} fields={[...fields.map(field => field.field), ...RECORD_SYSTEM_CODES]}
        device={device} renderReference={(reference, title) => state.states[reference.lookup_field]?.visible !== false &&
          <LookupLiveReference reference={reference} title={title} form={form} fields={fields} candidates={options} />}
        renderField={code => {
          const system = recordSystemField(code)
          if (system) return <Form.Item label={system.label}><Typography.Text type="secondary">{systemFieldText(code)}</Typography.Text></Form.Item>
          if (identityPolicy?.[code] === 'hidden') return null
          if (code === 'title') return <Form.Item label="标题" name="title"><Input /></Form.Item>
          const field = fields.find(item => item.field === code)
          if (!field || state.states[code]?.visible === false) return null
          const relation = design.relations.find(item => item.field_id === field.id)
          if (field.type === 'masterDetail') {
            const child = design.owned_subtables?.find(item => item.field_id === field.id)
            return <Form.Item label={field.label}>
            {relation && (child || relation.target_entity_id) ? <MasterDetailEditor previewOnly initialPlaceholder device={device} relationId={relation.id}
              targetEntityId={relation.target_entity_id} targetEntityName={field.label} mode="create" subtable={relation.subtable_json}
              key={resetKey} disabled={!canCreate || state.states[code]?.readonly || identityUID !== undefined && detailCanCreate[relation.id] !== true}
              fieldAccessOverride={identityUID !== undefined ? detailAccess[relation.id] || {} : undefined}
              designDetail={child?.design} loadOrganizationOptions={saved && relation.target_entity_id ? field => fetchDraftOrganizationFieldOptions(draft, field.id, identityUID, relation.target_entity_id) : undefined}
              lookupScope={relation.target_entity_id ? {
                scopeKey: draft.revision + ":" + String(identityUID),
                loadCandidates: (_, childRelation, params) => saved && relation.target_entity_id > 0
                  ? fetchDraftCandidates(draft, childRelation.id, params.keyword || '', params.page, relation.target_entity_id, identityUID)
                  : Promise.reject(new Error('保存草稿后可搜索真实候选')),
              } : undefined}
              onChange={change =>
                setDetailChanges(current => {
                  const next = { ...current }
                  if (change) next[relation.id] = change
                  else delete next[relation.id]
                  return JSON.stringify(next) === JSON.stringify(current) ? current : next
                })} />
               : <Typography.Text type="secondary">请选择明细来源</Typography.Text>}
          </Form.Item>
          }
          return <FieldFormItem field={field} previewOnly
            disabled={!canCreate || identityPolicy?.[code] === "read" || state.states[code]?.readonly || isComputedField(field) || (field.type === 'lookup' && !saved)}
            required={state.states[code]?.required} allowedOptions={state.states[code]?.options}
            options={options[field.id] || (['member', 'department'].includes(field.type) && field.props_json?.designer_component === field.type ? [] : undefined)} loading={searching[field.id]}
            hint={field.type === 'lookup' && !saved ? '保存草稿后可搜索真实候选。' : state.states[code]?.hint}
            onLookupMore={field.type === 'lookup' ? () => {
              const current = searchPage.current[field.id]
              if (current && hasMore[field.id]) void search(field, current.keyword, current.page + 1)
            } : undefined} lookupHasMore={hasMore[field.id]}
            onLookupSearch={keyword => void search(field, keyword)}
            onLookupChange={protectLookup(field.field, relation?.writeback_json, fields, () => form.getFieldsValue(true), patch => form.setFieldsValue(patch))}
            onLookupSelect={record => form.setFieldsValue(applyLookupWriteback(record, relation?.writeback_json, form.getFieldsValue(true)))} />
        }} />
      {simulationError && <Alert type="warning" message={simulationError} />}
      <Space style={{ marginTop: 20 }}>
        <Button disabled={!canCreate} loading={checking} onClick={() => void check(true)}>检查试填</Button>
        <Button onClick={() => { form.resetFields(); setResetKey(key => key + 1); setDetailChanges({}) }}>清空试填</Button>
      </Space>
    </Form>}
  </div>
}
