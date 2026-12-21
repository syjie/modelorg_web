import { describe, expect, it } from 'vitest'

import { formJsonFromEntityFields } from './Design'

describe('实体字段回显为流程表单', () => {
  it('保留已保存的控件属性与图片选项，不被类型默认值覆盖', () => {
    const formJson = formJsonFromEntityFields([
      {
        field: 'rating',
        type: 'number',
        label: '评分',
        sort: 1,
        props_json: {
          formFieldType: 'rate',
          max: 10,
          placeholder: '请评分',
        },
      },
      {
        field: 'picture',
        type: 'radio',
        label: '图片选择',
        sort: 2,
        options_json: [
          { label: '甲', value: 'a', image: '/a.png' },
          { label: '乙', value: 'b', image: '/b.png' },
        ],
        props_json: {
          formFieldType: 'imageRadio',
          placeholder: '选择图片',
        },
      },
    ])

    expect(formJson.rule[0].props).toMatchObject({
      formFieldType: 'rate',
      max: 10,
      placeholder: '请评分',
    })
    expect(formJson.rule[1].props).toMatchObject({
      formFieldType: 'imageRadio',
      placeholder: '选择图片',
      options: [
        { label: '甲', value: 'a', image: '/a.png' },
        { label: '乙', value: 'b', image: '/b.png' },
      ],
    })
  })
})
