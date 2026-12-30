export type RuleOperator =
  | 'eq'
  | 'ne'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'not_in'
  | 'contains'
  | 'between'
  | 'empty'
  | 'not_empty'

export type RuleOperand =
  | { kind: 'field'; field: string }
  | { kind: 'constant'; value?: unknown }
  | { kind: 'variable'; variable: string }

export type RuleCondition = {
  all?: RuleCondition[]
  any?: RuleCondition[]
  field?: string
  op?: RuleOperator | string
  value?: unknown
  right_field?: string
  left?: RuleOperand
  right?: RuleOperand
}

export type RuleActionName =
  | 'visible'
  | 'required'
  | 'readonly'
  | 'hint'
  | 'jump'
  | 'set'
  | 'clear'
  | 'filter_options'
  | 'fill_lookup'

export type RuleAction = {
  target: string
  action: RuleActionName
  value?: unknown
  overwrite?: boolean
  lookup_field?: string
  source_field?: string
}

export type DesignRule = {
  id: string
  name: string
  enabled: boolean
  priority: number
  trigger?: 'page_load' | 'field_change' | 'submit' | 'button_click' | string
  when: RuleCondition
  then: RuleAction[]
  else?: RuleAction[]
}

export type RuleTrace = {
  rule_id: string
  rule_name?: string
  triggered: boolean
  actions: string[]
}
