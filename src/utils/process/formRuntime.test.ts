import { describe, expect, it } from 'vitest'

import type { EntityFieldDTO } from '../../api/entity'
import type { ProcessFormJson } from '../../types/process'
import {
  isFlowFormVisibleField,
  mergeFormRuntimeFields,
  resolveFormRuntimeLayout,
} from './formRuntime'

const existingField: EntityFieldDTO = {
  id: 1,
  entity_id: 9,
  field: 'amount',
  type: 'number',
  label: '金额',
  default_source: '',
  sort: 1,
  status: 1,
  is_system: false,
}

const recursiveForm: ProcessFormJson = {
  options: {},
  rule: [
    { type: 'number', field: 'amount', title: '金额', props: { formFieldType: 'number' } },
    {
      type: 'divider',
      field: 'section',
      title: '说明',
      props: { formFieldType: 'divider' },
    },
    {
      type: 'subform',
      field: 'items',
      title: '明细',
      props: { formFieldType: 'subform' },
      children: [
        { type: 'input', field: 'item_name', title: '名称', props: { formFieldType: 'input' } },
        { type: 'input', field: 'item_note', title: '备注', props: { formFieldType: 'input' } },
      ],
    },
  ],
  designer: {
    schemaVersion: 1,
    layout: {
      version: 1,
      nodes: [
        { id: 'section', type: 'field', field: 'section' },
        { id: 'items', type: 'field', field: 'items' },
        {
          id: 'grid',
          type: 'grid',
          children: [
            { id: 'amount', type: 'field', field: 'amount' },
            { id: 'item_name', type: 'field', field: 'item_name' },
          ],
        },
      ],
    },
  },
}

describe('form runtime metadata', () => {
  it('accepts display and recursive fields in layout and synthesizes missing metadata', () => {
    expect(resolveFormRuntimeLayout(recursiveForm)).not.toBeNull()
    const fields = mergeFormRuntimeFields([existingField], recursiveForm)
    expect(fields[0]).toBe(existingField)
    expect(fields.map((field) => field.field)).toEqual(['amount', 'section', 'items'])
    expect(fields.find((field) => field.field === 'section')?.props_json?.formFieldType)
      .toBe('divider')
  })

  it('keeps parent-scope nested fields but excludes subform children and flow system fields', () => {
    const form: ProcessFormJson = {
      options: {},
      rule: [
        {
          type: 'input',
          field: 'wrapper',
          title: '普通父子字段',
          props: { formFieldType: 'input' },
          children: [{
            type: 'input',
            field: 'nested_note',
            title: '嵌套备注',
            props: { formFieldType: 'input' },
          }],
        },
        {
          type: 'subform',
          field: 'items',
          title: '明细',
          props: { formFieldType: 'subform' },
          children: [{
            type: 'input',
            field: 'item_name',
            title: '名称',
            props: { formFieldType: 'input' },
          }],
        },
        { type: 'input', field: 'title', title: '标题', props: { formFieldType: 'input' } },
        { type: 'input', field: 'submitter', title: '提交人', props: { formFieldType: 'input' } },
      ],
    }

    expect(mergeFormRuntimeFields([], form).map((field) => field.field)).toEqual([
      'wrapper',
      'nested_note',
      'items',
    ])
  })

  it('falls back to flat rendering when layout metadata is invalid', () => {
    const invalid: ProcessFormJson = {
      ...recursiveForm,
      designer: {
        schemaVersion: 1,
        layout: {
          version: 1,
          nodes: [{
            id: 'table',
            type: 'table',
            columns: [{ id: 'col', title: '列', width: '240', children: [] }],
          }],
        },
      },
    }
    expect(resolveFormRuntimeLayout(invalid)).toBeNull()
  })

  it('keeps legacy flat forms in recursive rule order when display fields are missing', () => {
    const reason: EntityFieldDTO = {
      ...existingField,
      id: 2,
      field: 'reason',
      type: 'input',
      label: '说明',
      sort: 2,
    }
    const form: ProcessFormJson = {
      options: {},
      rule: [
        { type: 'number', field: 'amount', title: '金额', props: { formFieldType: 'number' } },
        { type: 'divider', field: 'section', title: '分隔', props: { formFieldType: 'divider' } },
        { type: 'input', field: 'reason', title: '说明', props: { formFieldType: 'input' } },
      ],
    }
    expect(mergeFormRuntimeFields([existingField, reason], form).map((field) => field.field))
      .toEqual(['amount', 'section', 'reason'])
  })

  it('carries legacy form title settings into the desktop layout settings', () => {
    const form: ProcessFormJson = {
      ...recursiveForm,
      options: {
        form: {
          labelWidth: 160,
          labelPosition: 'right',
        },
      },
    }
    const layout = resolveFormRuntimeLayout(form)
    expect(layout?.desktop).toEqual({
      gap: 12,
      labelPosition: 'right',
      labelWidth: 160,
    })
  })
})

it('shows a calculation control only when it has a configured form formula', () => {
  const field = { ...existingField, field: 'total', props_json: { formFieldType: 'calculate' } }
  expect(isFlowFormVisibleField(field)).toBe(false)
  expect(isFlowFormVisibleField(field, {
    rule: [], options: {}, designer: { schemaVersion: 1, formulas: [
      { target: 'total', expression: 'amount * 2', result_type: 'number' },
    ] },
  })).toBe(true)
})
