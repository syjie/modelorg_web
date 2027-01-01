export type FormulaResultType = 'number' | 'string' | 'boolean' | 'date' | 'datetime' | ''
export type FormulaNullPolicy = 'propagate' | 'zero' | ''
export type FormulaValueType = Exclude<FormulaResultType, ''>

export function formulaFieldType(type?: string): FormulaValueType {
  const normalized = (type || '').toLowerCase()
  if (normalized === 'number' ||
    normalized === 'calculate' ||
    normalized === 'lookup' ||
    normalized === 'member' ||
    normalized === 'department') return 'number'
  if (normalized === 'switch') return 'boolean'
  if (normalized === 'date') return 'date'
  if (normalized === 'datetime') return 'datetime'
  return 'string'
}

export interface FormulaConfig {
  id?: string
  target?: string
  name?: string
  expression: string
  result_type?: FormulaResultType
  scale?: number | null
  null_policy?: FormulaNullPolicy
  formula_version?: number
  activated_at?: string
  redacted?: boolean
}

export interface FormulaContext {
  values: Record<string, unknown>
  variables?: Record<string, unknown>
  fieldTypes?: Record<string, string>
  now?: Date
  location?: string
}

export interface FormulaIssue {
  code: string
  position?: number
  end?: number
  message: string
}

export interface FormulaEvaluation {
  value: unknown
  type: FormulaResultType
  dependencies: string[]
}

export class FormulaError extends Error {
  code: string
  position: number
  end: number
  constructor(code: string, message: string, position = 0, end = position) {
    const range = position > 0
      ? end > position ? `（位置 ${position}-${end}）` : `（位置 ${position}）`
      : ''
    super(message + range)
    this.code = code
    this.position = position
    this.end = end
  }
}

export const FORMULA_VERSION = 1
const MAX_DEPTH = 64
const MAX_NODES = 512
const MAX_EVALUATION_STEPS = 100000
const MAX_NUMBER_DIGITS = 1000
const MAX_NUMBER_EXPONENT = 1000
const MAX_NUMERIC_DIGITS = 3000
const MAX_ROUND_SCALE = 1000

export const FORMULA_SYSTEM_VARIABLES = [
  'today',
  'now',
  'submit_time',
  'current_user',
  'current_user_id',
  'current_dept',
  'current_dept_id',
] as const

export interface FormulaFunctionDoc {
  name: string
  signature: string
  description: string
  example: string
  minArgs: number
  maxArgs: number
}

export const FORMULA_FUNCTIONS: FormulaFunctionDoc[] = [
  { name: 'IF', signature: 'IF(条件, 真值, 假值)', description: '只计算命中的分支', example: 'IF(amount > 1000, amount * 0.1, 0)', minArgs: 3, maxArgs: 3 },
  { name: 'SUM', signature: 'SUM(数值...)', description: '求和，忽略空值，空集合返回 0', example: 'SUM(a, b, c)', minArgs: 1, maxArgs: 100 },
  { name: 'AVG', signature: 'AVG(数值...)', description: '平均值，空集合返回空', example: 'AVG(a, b)', minArgs: 1, maxArgs: 100 },
  { name: 'MAX', signature: 'MAX(数值...)', description: '最大值，空集合返回空', example: 'MAX(a, b)', minArgs: 1, maxArgs: 100 },
  { name: 'MIN', signature: 'MIN(数值...)', description: '最小值，空集合返回空', example: 'MIN(a, b)', minArgs: 1, maxArgs: 100 },
  { name: 'COUNT', signature: 'COUNT(值...)', description: '统计非空项数量，空集合返回 0', example: 'COUNT(items)', minArgs: 1, maxArgs: 100 },
  { name: 'ROUND', signature: 'ROUND(数值, 小数位)', description: '十进制定点舍入，中点远离零', example: 'ROUND(total, 2)', minArgs: 2, maxArgs: 2 },
  { name: 'ABS', signature: 'ABS(数值)', description: '绝对值', example: 'ABS(diff)', minArgs: 1, maxArgs: 1 },
  { name: 'AND', signature: 'AND(条件...)', description: '任一为假即短路返回假', example: 'AND(a > 0, b > 0)', minArgs: 1, maxArgs: 100 },
  { name: 'OR', signature: 'OR(条件...)', description: '任一为真即短路返回真', example: 'OR(status == 1, status == 2)', minArgs: 1, maxArgs: 100 },
  { name: 'NOT', signature: 'NOT(条件)', description: '逻辑取反', example: 'NOT(ISEMPTY(name))', minArgs: 1, maxArgs: 1 },
  { name: 'ISEMPTY', signature: 'ISEMPTY(值)', description: '空值、空白字符串和空数组为真', example: 'ISEMPTY(note)', minArgs: 1, maxArgs: 1 },
  { name: 'CONCAT', signature: 'CONCAT(值...)', description: '拼接文本，忽略空值', example: "CONCAT(first_name, '-', last_name)", minArgs: 1, maxArgs: 100 },
  { name: 'LEFT', signature: 'LEFT(文本, 字符数)', description: '按字符截取左侧', example: 'LEFT(code, 3)', minArgs: 2, maxArgs: 2 },
  { name: 'RIGHT', signature: 'RIGHT(文本, 字符数)', description: '按字符截取右侧', example: 'RIGHT(code, 4)', minArgs: 2, maxArgs: 2 },
  { name: 'LEN', signature: 'LEN(文本)', description: '字符数量（中文按 1 个字符）', example: 'LEN(name)', minArgs: 1, maxArgs: 1 },
  { name: 'TRIM', signature: 'TRIM(文本)', description: '去除首尾空白', example: 'TRIM(name)', minArgs: 1, maxArgs: 1 },
  { name: 'TODAY', signature: 'TODAY()', description: '配置时区的今天', example: 'TODAY()', minArgs: 0, maxArgs: 0 },
  { name: 'NOW', signature: 'NOW()', description: '当前时间（服务端同一时间基准）', example: 'NOW()', minArgs: 0, maxArgs: 0 },
  { name: 'RANGE_START', signature: 'RANGE_START(日期时间范围)', description: '返回范围开始时间', example: 'RANGE_START(period)', minArgs: 1, maxArgs: 1 },
  { name: 'RANGE_END', signature: 'RANGE_END(日期时间范围)', description: '返回范围结束时间', example: 'RANGE_END(period)', minArgs: 1, maxArgs: 1 },
  { name: 'RANGE_DURATION', signature: 'RANGE_DURATION(日期时间范围, 单位)', description: 'day 首尾均计，hour/minute 按实际经过时长', example: "RANGE_DURATION(period, 'hour')", minArgs: 2, maxArgs: 2 },
  { name: 'DATEDIFF', signature: 'DATEDIFF(日期1, 日期2[, 单位])', description: '日期差值，单位 day/month/year', example: "DATEDIFF(end_date, start_date, 'day')", minArgs: 2, maxArgs: 3 },
  { name: 'DATEADD', signature: 'DATEADD(日期, 数量[, 单位])', description: '日期加减，单位 day/month/year', example: "DATEADD(start_date, 30, 'day')", minArgs: 2, maxArgs: 3 },
]

const FUNCTION_ARITY = new Map(
  FORMULA_FUNCTIONS.map((item) => [item.name, [item.minArgs, item.maxArgs] as const]),
)

type Token = {
  kind: 'number' | 'string' | 'identifier' | 'literal' | 'operator' | 'eof'
  value: string
  position: number
  end: number
  literal?: unknown
}

type Node =
  | { type: 'literal'; value: unknown; position: number; end: number }
  | { type: 'identifier'; name: string; position: number; end: number }
  | { type: 'unary'; operator: string; value: Node; position: number; end: number }
  | { type: 'binary'; operator: string; left: Node; right: Node; position: number; end: number }
  | { type: 'call'; name: string; args: Node[]; position: number; end: number }

function syntaxError(token: Token, message: string): FormulaError {
  return new FormulaError('formula.syntax_invalid', message, token.position, token.end)
}

function tokenize(input: string): Token[] {
  const chars = Array.from(input)
  const tokens: Token[] = []
  let index = 0
  while (index < chars.length) {
    const current = chars[index]
    if (/\s/.test(current)) {
      index += 1
      continue
    }
    const position = index + 1
    if (/[0-9]/.test(current) || (current === '.' && /[0-9]/.test(chars[index + 1] || ''))) {
      let end = index + 1
      while (end < chars.length && /[0-9.]/.test(chars[end])) end += 1
      if (end < chars.length && /[eE]/.test(chars[end])) {
        let exponent = end + 1
        if (exponent < chars.length && /[+-]/.test(chars[exponent])) exponent += 1
        if (exponent < chars.length && /[0-9]/.test(chars[exponent])) {
          end = exponent + 1
          while (end < chars.length && /[0-9]/.test(chars[end])) end += 1
        }
      }
      const raw = chars.slice(index, end).join('')
      if (!ratFromText(raw)) {
        throw new FormulaError('formula.number_invalid', '数字格式不正确', position, end)
      }
      tokens.push({ kind: 'number', value: raw, position, end })
      index = end
      continue
    }
    if (current === '"' || current === "'") {
      const quote = current
      index += 1
      let text = ''
      while (index < chars.length && chars[index] !== quote) {
        if (chars[index] === '\\' && index + 1 < chars.length) index += 1
        text += chars[index]
        index += 1
      }
      if (index >= chars.length) {
        throw new FormulaError('formula.string_unterminated', '字符串缺少结束引号', position, chars.length + 1)
      }
      index += 1
      tokens.push({ kind: 'string', value: text, position, end: index, literal: text })
      continue
    }
    if (/[A-Za-z_\u4e00-\u9fa5]/.test(current)) {
      let end = index + 1
      while (end < chars.length && /[A-Za-z0-9_\u4e00-\u9fa5]/.test(chars[end])) end += 1
      const word = chars.slice(index, end).join('')
      const lower = word.toLowerCase()
      if (lower === 'true' || lower === 'false') {
        tokens.push({ kind: 'literal', value: word, position, end, literal: lower === 'true' })
      } else if (lower === 'null') {
        tokens.push({ kind: 'literal', value: word, position, end, literal: null })
      } else {
        tokens.push({ kind: 'identifier', value: word, position, end })
      }
      index = end
      continue
    }
    const two = chars.slice(index, index + 2).join('')
    if (['==', '!=', '>=', '<='].includes(two)) {
      tokens.push({ kind: 'operator', value: two, position, end: position + 1 })
      index += 2
      continue
    }
    if ('+-*/%><(),'.includes(current)) {
      tokens.push({ kind: 'operator', value: current, position, end: position })
      index += 1
      continue
    }
    throw new FormulaError('formula.character_invalid', `不支持的字符 ${JSON.stringify(current)}`, position, position)
  }
  tokens.push({ kind: 'eof', value: '', position: chars.length + 1, end: chars.length + 1 })
  return tokens
}

function operatorPrecedence(operator: string): number {
  if (['==', '!=', '>', '>=', '<', '<='].includes(operator)) return 10
  if (operator === '+' || operator === '-') return 20
  if (operator === '*' || operator === '/' || operator === '%') return 30
  if (operator === '(') return 5
  return -1
}

class Parser {
  tokens: Token[]
  position = 0
  depth = 0
  nodes = 0
  constructor(tokens: Token[]) {
    this.tokens = tokens
  }
  peek(): Token {
    return this.tokens[this.position] || {
      kind: 'eof',
      value: '',
      position: this.tokens.length + 1,
      end: this.tokens.length + 1,
    }
  }
  next(): Token {
    const token = this.peek()
    if (this.position < this.tokens.length) this.position += 1
    return token
  }
  addNode(node: Node): Node {
    this.nodes += 1
    if (this.nodes > MAX_NODES) {
      throw new FormulaError('formula.nodes_exceeded', '公式节点超过限制')
    }
    return node
  }
  parseExpression(minPrecedence: number): Node {
    this.depth += 1
    if (this.depth > MAX_DEPTH) {
      throw new FormulaError('formula.depth_exceeded', '公式嵌套超过限制')
    }
    try {
      let left = this.parsePrefix()
      for (;;) {
        const operator = this.peek()
        const precedence = operatorPrecedence(operator.value)
        if (precedence < minPrecedence) break
        this.next()
        const right = this.parseExpression(precedence + 1)
        left = this.addNode({
          type: 'binary',
          operator: operator.value,
          left,
          right,
          position: left.position,
          end: right.end,
        })
      }
      return left
    } finally {
      this.depth -= 1
    }
  }
  parsePrefix(): Node {
    const token = this.next()
    if (token.kind === 'eof') throw syntaxError(token, '表达式不完整')
    if (token.kind === 'number') {
      return this.addNode({
        type: 'literal',
        value: ratFromText(token.value),
        position: token.position,
        end: token.end,
      })
    }
    if (token.kind === 'string' || token.kind === 'literal') {
      return this.addNode({
        type: 'literal',
        value: token.literal,
        position: token.position,
        end: token.end,
      })
    }
    if (token.kind === 'operator' && (token.value === '+' || token.value === '-')) {
      const value = this.parseExpression(70)
      return this.addNode({
        type: 'unary',
        operator: token.value,
        value,
        position: token.position,
        end: value.end,
      })
    }
    if (token.kind === 'operator' && token.value === '(') {
      const value = this.parseExpression(0)
      const closing = this.next()
      if (closing.value !== ')') throw syntaxError(closing, '缺少右括号')
      return value
    }
    if (token.kind === 'identifier') {
      if (this.peek().value === '(') {
        this.next()
        const args: Node[] = []
        if (this.peek().value !== ')') {
          for (;;) {
            args.push(this.parseExpression(0))
            if (this.peek().value !== ',') break
            this.next()
          }
        }
        const closing = this.next()
        if (closing.value !== ')') throw syntaxError(closing, '函数调用缺少右括号')
        validateFunctionCall(token.value, args.length, token.position, token.end)
        return this.addNode({
          type: 'call',
          name: token.value,
          args,
          position: token.position,
          end: closing.end,
        })
      }
      return this.addNode({
        type: 'identifier',
        name: token.value,
        position: token.position,
        end: token.end,
      })
    }
    throw syntaxError(token, '无法识别的表达式片段')
  }
}

function validateFunctionCall(name: string, count: number, position: number, end: number) {
  const upper = name.toUpperCase()
  const arity = FUNCTION_ARITY.get(upper)
  if (!arity) {
    throw new FormulaError('formula.function_unknown', `未知函数 ${upper}`, position, end)
  }
  if (count < arity[0] || count > arity[1]) {
    throw new FormulaError(
      'formula.argument_count',
      `函数 ${upper} 需要 ${arity[0]} 到 ${arity[1]} 个参数`,
      position,
      end,
    )
  }
}

function parseExpression(input: string): Node {
  const parser = new Parser(tokenize(input))
  const result = parser.parseExpression(0)
  if (parser.peek().kind !== 'eof') throw syntaxError(parser.peek(), '表达式包含未解析内容')
  return result
}

function collectIdentifierNodes(node: Node, out: Node[]) {
  if (node.type === 'identifier') {
    out.push(node)
    return
  }
  if (node.type === 'unary') collectIdentifierNodes(node.value, out)
  if (node.type === 'binary') {
    collectIdentifierNodes(node.left, out)
    collectIdentifierNodes(node.right, out)
  }
  if (node.type === 'call') {
    node.args.forEach((arg) => collectIdentifierNodes(arg, out))
  }
}

export function extractFormulaDependencies(expression: string): string[] {
  const node = parseExpression(expression)
  const identifiers: Node[] = []
  collectIdentifierNodes(node, identifiers)
  const out = new Set<string>()
  identifiers.forEach((identifier) => {
    if (identifier.type === 'identifier') out.add(identifier.name)
  })
  return Array.from(out).sort()
}

function validateIdentifier(
  name: string,
  fieldTypes: Record<string, string>,
  position?: number,
  end?: number,
) {
  if (Object.prototype.hasOwnProperty.call(fieldTypes, name)) return
  if ((FORMULA_SYSTEM_VARIABLES as readonly string[]).includes(name)) return
  throw new FormulaError(
    'formula.field_missing',
    `公式引用了不存在字段 ${name}`,
    position,
    end,
  )
}

function isRatLiteral(value: unknown): value is Rat {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'n' in value &&
    'd' in value &&
    typeof (value as Rat).n === 'bigint' &&
    typeof (value as Rat).d === 'bigint',
  )
}

function numericCompatible(node: Node, inferred: string): boolean {
  if (inferred === 'number' || inferred === 'unknown') return true
  if (inferred !== 'string') return false
  return node.type === 'literal' && typeof node.value === 'string'
    ? numberRat(node.value) != null
    : true
}

function isDateLike(valueType: string): boolean {
  return valueType === 'date' || valueType === 'datetime'
}

function comparisonTypesCompatible(
  leftNode: Node,
  leftType: string,
  rightNode: Node,
  rightType: string,
): boolean {
  if (leftType === 'unknown' || rightType === 'unknown') return true
  if (leftType === 'boolean' || rightType === 'boolean') return leftType === rightType
  if (leftType === 'number' || rightType === 'number') {
    return numericCompatible(leftNode, leftType) && numericCompatible(rightNode, rightType)
  }
  if (isDateLike(leftType) && isDateLike(rightType)) return true
  return leftType === rightType || leftType === 'string' || rightType === 'string'
}

function unionTypes(...types: string[]): string {
  let result = ''
  for (const item of types) {
    if (!item || item === 'unknown') continue
    if (!result) {
      result = item
      continue
    }
    if (result !== item) return 'unknown'
  }
  return result || 'unknown'
}

function resultTypeCompatible(inferred: string, configured: string): boolean {
  if (
    inferred === 'unknown' ||
    configured === '' ||
    configured === 'string' ||
    configured === 'boolean'
  ) {
    return true
  }
  if (configured === 'number') return inferred === 'number'
  if (configured === 'date' || configured === 'datetime') {
    return inferred === 'date' || inferred === 'datetime' || inferred === 'string'
  }
  return true
}

function issueAtNode(node: Node, code: string, message: string): FormulaIssue {
  return { code, message, position: node.position, end: node.end }
}

function inferExpressionType(
  node: Node,
  fieldTypes: Record<string, string>,
  issues: FormulaIssue[],
): string {
  if (node.type === 'literal') {
    if (isRatLiteral(node.value) || typeof node.value === 'number') return 'number'
    if (typeof node.value === 'boolean') return 'boolean'
    if (typeof node.value === 'string') return 'string'
    return 'unknown'
  }
  if (node.type === 'identifier') {
    if (node.name === 'today') return 'date'
    if (node.name === 'now' || node.name === 'submit_time') return 'string'
    if (node.name === 'current_user' || node.name === 'current_dept') return 'string'
    if (node.name === 'current_user_id' || node.name === 'current_dept_id') {
      return 'number'
    }
    const type = (fieldTypes[node.name] || '').toLowerCase()
    if (type === 'number') return 'number'
    if (type === 'boolean') return 'boolean'
    if (type === 'date') return 'date'
    if (type === 'datetime') return 'datetime'
    if (['string', 'input', 'textarea', 'richtext', 'select', 'radio', 'switch'].includes(type)) {
      return 'string'
    }
    return 'unknown'
  }
  if (node.type === 'unary') {
    const valueType = inferExpressionType(node.value, fieldTypes, issues)
    if (!numericCompatible(node.value, valueType)) {
      issues.push(issueAtNode(node, 'formula.type_invalid', '一元运算的参数必须为数值'))
      return 'unknown'
    }
    return 'number'
  }
  if (node.type === 'binary') {
    const leftType = inferExpressionType(node.left, fieldTypes, issues)
    const rightType = inferExpressionType(node.right, fieldTypes, issues)
    if (['==', '!=', '>', '>=', '<', '<='].includes(node.operator)) {
      if (!comparisonTypesCompatible(node.left, leftType, node.right, rightType)) {
        issues.push(issueAtNode(node, 'formula.type_invalid', '比较操作数类型不兼容'))
      }
      return 'boolean'
    }
    if (node.operator === '+') {
      if (leftType === 'string' || rightType === 'string') return 'string'
      if (numericCompatible(node.left, leftType) && numericCompatible(node.right, rightType)) {
        return 'number'
      }
      issues.push(issueAtNode(node, 'formula.type_invalid', '加法操作数类型不兼容'))
      return 'unknown'
    }
    if (!numericCompatible(node.left, leftType) || !numericCompatible(node.right, rightType)) {
      issues.push(issueAtNode(node, 'formula.type_invalid', '算术运算需要数值'))
      return 'unknown'
    }
    return 'number'
  }

  const name = node.name.toUpperCase()
  const argumentTypes = node.args.map((argument) =>
    inferExpressionType(argument, fieldTypes, issues),
  )
  const requireNumeric = (index: number, label: string) => {
    const argument = node.args[index]
    if (argument && !numericCompatible(argument, argumentTypes[index])) {
      issues.push(issueAtNode(
        argument,
        'formula.type_invalid',
        `${name} 的参数 ${label} 必须为数值`,
      ))
    }
  }
  const validateDateArgument = (index: number) => {
    const argument = node.args[index]
    if (!argument) return
    const type = argumentTypes[index]
    if (['date', 'datetime', 'unknown', 'string'].includes(type)) return
    issues.push(issueAtNode(argument, 'formula.type_invalid', `${name} 的日期参数类型不合法`))
  }
  switch (name) {
    case 'IF':
      return unionTypes(argumentTypes[1], argumentTypes[2])
    case 'AND':
    case 'OR':
    case 'NOT':
    case 'ISEMPTY':
      return 'boolean'
    case 'SUM':
    case 'AVG':
    case 'MAX':
    case 'MIN':
      node.args.forEach((argument, index) => {
        if (!numericCompatible(argument, argumentTypes[index])) {
          issues.push(issueAtNode(argument, 'formula.type_invalid', `${name} 的参数必须为数值`))
        }
      })
      return name === 'MAX' || name === 'MIN' ? unionTypes(...argumentTypes) : 'number'
    case 'COUNT':
      return 'number'
    case 'ROUND':
      requireNumeric(0, '1')
      requireNumeric(1, '2')
      if (node.args[1]) {
        const scale = constantNumber(node.args[1])
        if (scale) {
          const integerScale = int64Integer(scale)
          if (integerScale == null) {
            issues.push(issueAtNode(
              node.args[1],
              'formula.type_invalid',
              'ROUND 小数位必须为整数',
            ))
          } else if (
            integerScale < -BigInt(MAX_ROUND_SCALE) ||
            integerScale > BigInt(MAX_ROUND_SCALE)
          ) {
            issues.push(issueAtNode(
              node.args[1],
              'formula.argument_invalid',
              'ROUND 小数位超出允许范围',
            ))
          }
        }
      }
      return 'number'
    case 'ABS':
      requireNumeric(0, '1')
      return 'number'
    case 'CONCAT':
      return 'string'
    case 'LEFT':
    case 'RIGHT':
      requireNumeric(1, '2')
      return 'string'
    case 'LEN':
      return 'number'
    case 'TRIM':
      return 'string'
    case 'TODAY':
      return 'date'
    case 'NOW':
      return 'string'
    case 'RANGE_START':
    case 'RANGE_END':
    case 'RANGE_DURATION':
      if (node.args[0] && !['string', 'unknown'].includes(argumentTypes[0])) {
        issues.push(issueAtNode(node.args[0], 'formula.type_invalid', `${name} 需要日期时间范围字段`))
      }
      return name === 'RANGE_DURATION' ? 'number' : 'datetime'
    case 'DATEDIFF':
      validateDateArgument(0)
      validateDateArgument(1)
      return 'number'
    case 'DATEADD':
      validateDateArgument(0)
      requireNumeric(1, '2')
      return 'date'
    default:
      return 'unknown'
  }
}

export function validateFormula(
  config: FormulaConfig,
  fieldTypes: Record<string, string>,
): FormulaIssue[] {
  const issues: FormulaIssue[] = []
  if (!config.expression?.trim()) {
    return [{ code: 'formula.expression_required', message: '公式表达式不能为空' }]
  }
  if (config.scale != null && (config.scale < 0 || config.scale > 12)) {
    issues.push({ code: 'formula.scale_invalid', message: '小数位必须在 0 到 12 之间' })
  }
  if ((config.formula_version ?? 0) < 0 || (config.formula_version ?? 0) > FORMULA_VERSION) {
    issues.push({
      code: 'formula.version_unsupported',
      message: `公式版本 ${config.formula_version} 不受支持，当前支持版本 ${FORMULA_VERSION}`,
    })
  }
  if (config.result_type && !['number', 'string', 'boolean', 'date', 'datetime'].includes(config.result_type)) {
    issues.push({ code: 'formula.result_type_invalid', message: `公式结果类型 ${config.result_type} 不受支持` })
  }
  try {
    const node = parseExpression(config.expression)
    const identifiers: Node[] = []
    collectIdentifierNodes(node, identifiers)
    for (const identifier of identifiers) {
      if (identifier.type !== 'identifier') continue
      try {
        validateIdentifier(
          identifier.name,
          fieldTypes,
          identifier.position,
          identifier.end,
        )
      } catch (error) {
        const formulaError = error as FormulaError
        if (!issues.some((issue) =>
          issue.code === formulaError.code &&
          issue.position === formulaError.position &&
          issue.end === formulaError.end
        )) {
          issues.push({
            code: formulaError.code,
            position: formulaError.position,
            end: formulaError.end,
            message: formulaError.message,
          })
        }
      }
    }
    const staticIssues: FormulaIssue[] = []
    const inferred = inferExpressionType(node, fieldTypes, staticIssues)
    if (config.result_type && !resultTypeCompatible(inferred, config.result_type)) {
      staticIssues.push({
        code: 'formula.result_type_mismatch',
        position: node.position,
        end: node.end,
        message: `公式结果类型 ${config.result_type} 与表达式类型 ${inferred} 不兼容`,
      })
    }
    issues.push(...staticIssues)
  } catch (error) {
    if (error instanceof FormulaError) {
      issues.push({
        code: error.code,
        position: error.position,
        end: error.end,
        message: error.message,
      })
    } else {
      issues.push({ code: 'formula.syntax_invalid', message: String(error) })
    }
  }
  return issues
}

type Rat = { n: bigint; d: bigint }

function absBig(value: bigint): bigint {
  return value < 0n ? -value : value
}

function gcd(a: bigint, b: bigint): bigint {
  let left = absBig(a)
  let right = absBig(b)
  while (right !== 0n) {
    const next = left % right
    left = right
    right = next
  }
  return left || 1n
}

function rat(n: bigint, d = 1n): Rat {
  const sign = d < 0n ? -1n : 1n
  const divisor = gcd(n, d)
  return { n: (n * sign) / divisor, d: (absBig(d)) / divisor }
}

function ratWithinLimits(value: Rat): boolean {
  return absBig(value.n).toString(10).length <= MAX_NUMERIC_DIGITS &&
    absBig(value.d).toString(10).length <= MAX_NUMERIC_DIGITS
}

function checkedRat(n: bigint, d = 1n): Rat {
  const value = rat(n, d)
  if (!ratWithinLimits(value)) {
    throw new FormulaError('formula.overflow', '公式数值超出范围')
  }
  return value
}

function pow10(exp: number): bigint {
  return 10n ** BigInt(exp)
}

function ratFromText(text: string): Rat | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(trimmed)
  if (!match) return null
  const [, sign, integer, fraction = '', exponentRaw = '0'] = match
  if (!integer && !fraction) return null
  const digits = `${integer}${fraction}` || '0'
  if (digits.length > MAX_NUMBER_DIGITS) return null
  const exponent = Number(exponentRaw)
  if (!Number.isFinite(exponent) || Math.abs(exponent) > MAX_NUMBER_EXPONENT) return null
  let numerator = BigInt(digits) * (sign === '-' ? -1n : 1n)
  let denominator = pow10(fraction.length)
  if (exponent > 0) numerator *= pow10(exponent)
  if (exponent < 0) denominator *= pow10(-exponent)
  const value = rat(numerator, denominator)
  return ratWithinLimits(value) ? value : null
}

function numberRat(value: unknown): Rat | null {
  if (value && typeof value === 'object' && 'n' in value && 'd' in value) {
    const candidate = value as Rat
    if (typeof candidate.n === 'bigint' && typeof candidate.d === 'bigint' && candidate.d !== 0n) {
      return ratWithinLimits(candidate) ? candidate : null
    }
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    return ratFromText(String(value))
  }
  if (typeof value === 'bigint') {
    const candidate = { n: value, d: 1n }
    return ratWithinLimits(candidate) ? candidate : null
  }
  if (typeof value === 'string') return ratFromText(value)
  return null
}

function constantNumber(node: Node): Rat | null {
  if (node.type === 'literal') return numberRat(node.value)
  if (node.type !== 'unary') return null
  const value = constantNumber(node.value)
  if (!value) return null
  return node.operator === '-' ? { n: -value.n, d: value.d } : value
}

export function compareFormulaNumbers(left: unknown, right: unknown): number | null {
  const leftNumber = numberRat(left)
  const rightNumber = numberRat(right)
  if (!leftNumber || !rightNumber) return null
  const difference = leftNumber.n * rightNumber.d - rightNumber.n * leftNumber.d
  return difference === 0n ? 0 : difference > 0n ? 1 : -1
}

function addRat(left: Rat, right: Rat): Rat {
  return checkedRat(left.n * right.d + right.n * left.d, left.d * right.d)
}
function subRat(left: Rat, right: Rat): Rat {
  return checkedRat(left.n * right.d - right.n * left.d, left.d * right.d)
}
function mulRat(left: Rat, right: Rat): Rat {
  return checkedRat(left.n * right.n, left.d * right.d)
}
function divRat(left: Rat, right: Rat): Rat {
  if (right.n === 0n) throw new FormulaError('formula.divide_zero', '除数不能为 0')
  return checkedRat(left.n * right.d, left.d * right.n)
}

function formatRatDecimal(value: Rat): string {
  const negative = value.n < 0n
  const numerator = absBig(value.n)
  if (numerator % value.d === 0n) {
    const integer = numerator / value.d
    return `${negative && integer !== 0n ? '-' : ''}${integer}`
  }
  let reducedDenominator = value.d
  let twos = 0
  let fives = 0
  while (reducedDenominator % 2n === 0n) {
    reducedDenominator /= 2n
    twos += 1
  }
  while (reducedDenominator % 5n === 0n) {
    reducedDenominator /= 5n
    fives += 1
  }
  let text: string
  if (reducedDenominator === 1n) {
    const digits = Math.max(twos, fives)
    const scaled = numerator * pow10(digits) / value.d
    const raw = scaled.toString().padStart(digits + 1, '0')
    const point = raw.length - digits
    text = `${raw.slice(0, point)}.${raw.slice(point)}`
  } else {
    let remainder = numerator % value.d
    const fraction: string[] = []
    for (let index = 0; index < 16; index += 1) {
      remainder *= 10n
      fraction.push((remainder / value.d).toString())
      remainder %= value.d
      if (remainder === 0n) break
    }
    text = `${numerator / value.d}.${fraction.join('')}`
    text = text.replace(/0+$/, '').replace(/\.$/, '')
  }
  return negative ? `-${text}` : text
}

function roundRat(value: Rat, scale: number): Rat {
  if (scale < -MAX_ROUND_SCALE || scale > MAX_ROUND_SCALE) {
    throw new FormulaError('formula.argument_invalid', 'ROUND 小数位超出允许范围')
  }
  const factor = pow10(Math.abs(scale))
  const scaled = scale >= 0
    ? rat(value.n * factor, value.d)
    : rat(value.n, value.d * factor)
  let quotient = scaled.n / scaled.d
  const remainder = scaled.n % scaled.d
  if (absBig(remainder) * 2n >= absBig(scaled.d)) {
    quotient += scaled.n >= 0n ? 1n : -1n
  }
  const result: Rat = { n: quotient, d: 1n }
  const rounded = scale >= 0
    ? rat(result.n, factor)
    : rat(result.n * factor, 1n)
  if (!ratWithinLimits(rounded)) {
    throw new FormulaError('formula.overflow', '公式数值超出范围')
  }
  return rounded
}

function coerceNumber(value: unknown): Rat {
  const number = numberRat(value)
  if (!number) throw new FormulaError('formula.type_invalid', '算术运算需要数值')
  return number
}

function incompatibleOperandTypes(): never {
  throw new FormulaError('formula.type_invalid', '比较操作数类型不兼容')
}

function compareValues(left: unknown, right: unknown, location?: string): number {
  const leftNumber = numberRat(left)
  const rightNumber = numberRat(right)
  if (leftNumber && rightNumber) {
    const diff = subRat(leftNumber, rightNumber)
    return diff.n === 0n ? 0 : diff.n > 0n ? 1 : -1
  }
  if (typeof left === 'boolean' || typeof right === 'boolean') {
    if (typeof left !== 'boolean' || typeof right !== 'boolean') incompatibleOperandTypes()
    if (left === right) return 0
    return left ? 1 : -1
  }
  const leftDate = parseDateValue(left, location)
  const rightDate = parseDateValue(right, location)
  if (leftDate && rightDate) {
    return leftDate.getTime() === rightDate.getTime() ? 0 : leftDate.getTime() > rightDate.getTime() ? 1 : -1
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left === right ? 0 : left > right ? 1 : -1
  }
  return incompatibleOperandTypes()
}

function equalValues(left: unknown, right: unknown, location?: string): boolean {
  const leftNumber = numberRat(left)
  const rightNumber = numberRat(right)
  if (leftNumber && rightNumber) return subRat(leftNumber, rightNumber).n === 0n
  if (typeof left === 'boolean' || typeof right === 'boolean') {
    if (typeof left !== 'boolean' || typeof right !== 'boolean') incompatibleOperandTypes()
    return left === right
  }
  const leftDate = parseDateValue(left, location)
  const rightDate = parseDateValue(right, location)
  if (leftDate && rightDate) return leftDate.getTime() === rightDate.getTime()
  if (typeof left === 'string' && typeof right === 'string') return left === right
  return incompatibleOperandTypes()
}

function fmt(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value && typeof value === 'object' && 'n' in value && 'd' in value) {
    return formatRatDecimal(value as Rat)
  }
  if (Array.isArray(value)) return value.map((item) => fmt(item)).join(',')
  return String(value)
}

function truth(value: unknown): boolean {
  if (value == null) return false
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value !== ''
  const number = numberRat(value)
  if (number) return number.n !== 0n
  return true
}

function isEmptyValue(value: unknown): boolean {
  if (value == null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  return false
}

function int64Integer(value: unknown): bigint | null {
  const number = numberRat(value)
  const minimum = -(1n << 63n)
  const maximum = (1n << 63n) - 1n
  if (!number || number.d !== 1n || number.n < minimum || number.n > maximum) return null
  return number.n
}

function flattenValues(values: unknown[], budget: { remaining: number }): unknown[] {
  const result: unknown[] = []
  for (const value of values) {
    if (Array.isArray(value)) {
      budget.remaining -= value.length
      if (budget.remaining < 0) throw new FormulaError('formula.cost_exceeded', '公式计算量超过限制')
      result.push(...flattenValues(value, budget))
    } else {
      result.push(value)
    }
  }
  return result
}

type DateParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  millisecond: number
}

function validDateParts(parts: Omit<DateParts, 'millisecond'>): boolean {
  const check = utcDateFromParts(
    parts.year,
    parts.month,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  return (
    check.getUTCFullYear() === parts.year &&
    check.getUTCMonth() === parts.month - 1 &&
    check.getUTCDate() === parts.day &&
    check.getUTCHours() === parts.hour &&
    check.getUTCMinutes() === parts.minute &&
    check.getUTCSeconds() === parts.second
  )
}

function utcDateFromParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): Date {
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, millisecond)
  return date
}

function localDateFromParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): Date {
  const date = new Date(0)
  date.setHours(0, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  date.setHours(hour, minute, second, millisecond)
  return date
}

function datePartsInZone(date: Date, location?: string): DateParts {
  if (!location) {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      millisecond: date.getMilliseconds(),
    }
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: location,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    era: 'short',
  })
  const values: Record<string, number> = {}
  let era = ''
  formatter.formatToParts(date).forEach((part) => {
    if (part.type === 'era') era = part.value
    else if (part.type !== 'literal') values[part.type] = Number(part.value)
  })
  return {
    year: era.startsWith('B') ? 1 - values.year : values.year,
    month: values.month,
    day: values.day,
    hour: values.hour || 0,
    minute: values.minute || 0,
    second: values.second || 0,
    millisecond: date.getUTCMilliseconds(),
  }
}

function zoneOffsetMilliseconds(date: Date, location?: string): number {
  const parts = datePartsInZone(date, location)
  const representedAsUTC = utcDateFromParts(
    parts.year,
    parts.month,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond,
  ).getTime()
  return representedAsUTC - date.getTime()
}

function instantFromParts(parts: DateParts, location?: string): Date | null {
  if (!validDateParts(parts)) return null
  if (!location) {
    const local = localDateFromParts(
      parts.year,
      parts.month,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      parts.millisecond,
    )
    return Number.isNaN(local.getTime()) ? null : local
  }
  let instant = utcDateFromParts(
    parts.year,
    parts.month,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond,
  ).getTime()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    instant = utcDateFromParts(
      parts.year,
      parts.month,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      parts.millisecond,
    ).getTime() - zoneOffsetMilliseconds(new Date(instant), location)
  }
  const result = new Date(instant)
  const actual = datePartsInZone(result, location)
  if (
    actual.year !== parts.year ||
    actual.month !== parts.month ||
    actual.day !== parts.day ||
    actual.hour !== parts.hour ||
    actual.minute !== parts.minute ||
    actual.second !== parts.second
  ) {
    return null
  }
  return result
}

function parseDateValue(value: unknown, location?: string): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime())
  if (value == null) return null
  const text = String(value).trim()
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (dateOnly) {
    return instantFromParts({
      year: Number(dateOnly[1]),
      month: Number(dateOnly[2]),
      day: Number(dateOnly[3]),
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    }, location)
  }
  const monthOnly = /^(\d{4})-(\d{2})$/.exec(text)
  if (monthOnly) {
    return instantFromParts({
      year: Number(monthOnly[1]),
      month: Number(monthOnly[2]),
      day: 1,
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    }, location)
  }
  const offsetDateTime = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(text)
  if (offsetDateTime) {
    const parts = {
      year: Number(offsetDateTime[1]),
      month: Number(offsetDateTime[2]),
      day: Number(offsetDateTime[3]),
      hour: Number(offsetDateTime[4]),
      minute: Number(offsetDateTime[5]),
      second: Number(offsetDateTime[6]),
    }
    if (!validDateParts(parts)) return null
    const parsed = new Date(text)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  const localDateTime = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text)
  if (localDateTime) {
    return instantFromParts({
      year: Number(localDateTime[1]),
      month: Number(localDateTime[2]),
      day: Number(localDateTime[3]),
      hour: Number(localDateTime[4]),
      minute: Number(localDateTime[5]),
      second: Number(localDateTime[6]),
      millisecond: 0,
    }, location)
  }
  return null
}

function datePartsOfValue(value: unknown, location?: string): DateParts | null {
  const date = parseDateValue(value, location)
  return date ? datePartsInZone(date, location) : null
}

export function isValidFormulaDate(value: unknown, location?: string): boolean {
  return parseDateValue(value, location) != null
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatFormulaDate(date: Date, location?: string): string {
  const parts = datePartsInZone(date, location)
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`
}

export function formatFormulaDateTime(date: Date, location?: string): string {
  const parts = datePartsInZone(date, location)
  const offsetMinutes = Math.trunc(zoneOffsetMilliseconds(date, location) / 60000)
  const zoneSuffix = offsetMinutes === 0
    ? 'Z'
    : `${offsetMinutes > 0 ? '+' : '-'}${pad2(Math.trunc(Math.abs(offsetMinutes) / 60))}:${pad2(Math.abs(offsetMinutes) % 60)}`
  const fraction = parts.millisecond ? `.${String(parts.millisecond).padStart(3, '0')}` : ''
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}${fraction}${zoneSuffix}`
}

function addDays(date: Date, amount: bigint, unit: string, location?: string): Date | null {
  const parts = datePartsInZone(date, location)
  if (parts.year < 0 || parts.year > 9999) return null
  if (unit === 'day' && (amount < -4_000_000n || amount > 4_000_000n)) return null
  if (unit === 'month' && (amount < -120_000n || amount > 120_000n)) return null
  if (unit === 'year' && (amount < -10_000n || amount > 10_000n)) return null
  const calendarAmount = Number(amount)
  const calendar = utcDateFromParts(
    parts.year,
    parts.month,
    parts.day + (unit === 'day' ? calendarAmount : 0),
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond,
  )
  if (unit === 'month') calendar.setUTCMonth(calendar.getUTCMonth() + calendarAmount)
  if (unit === 'year') calendar.setUTCFullYear(calendar.getUTCFullYear() + calendarAmount)
  if (calendar.getUTCFullYear() < 0 || calendar.getUTCFullYear() > 9999) return null
  return instantFromParts({
    year: calendar.getUTCFullYear(),
    month: calendar.getUTCMonth() + 1,
    day: calendar.getUTCDate(),
    hour: calendar.getUTCHours(),
    minute: calendar.getUTCMinutes(),
    second: calendar.getUTCSeconds(),
    millisecond: calendar.getUTCMilliseconds(),
  }, location)
}

class Evaluator {
  context: FormulaContext
  now: Date
  budget = { remaining: MAX_EVALUATION_STEPS }
  constructor(context: FormulaContext) {
    this.context = context
    this.now = context.now ? new Date(context.now.getTime()) : new Date(0)
  }
  spend(steps: number) {
    this.budget.remaining -= Math.max(1, steps)
    if (this.budget.remaining < 0) {
      throw new FormulaError('formula.cost_exceeded', '公式计算量超过限制')
    }
  }
  evaluate(node: Node): unknown {
    try {
      this.spend(1)
      switch (node.type) {
        case 'literal':
          return node.value
        case 'identifier':
          return this.identifier(node.name)
        case 'unary': {
          const value = this.evaluate(node.value)
          if (value == null) return value
          const number = coerceNumber(value)
          return node.operator === '-' ? rat(-number.n, number.d) : number
        }
        case 'binary':
          return this.binary(node)
        case 'call':
          return this.call(node)
      }
    } catch (error) {
      if (error instanceof FormulaError && error.position === 0) {
        error.position = node.position
        error.end = node.end
      }
      throw error
    }
  }
  identifier(name: string): unknown {
    if (Object.prototype.hasOwnProperty.call(this.context.values, name)) {
      return this.context.values[name]
    }
    if (this.context.variables && Object.prototype.hasOwnProperty.call(this.context.variables, name)) {
      return this.context.variables[name]
    }
    if (name === 'today') return formatFormulaDate(this.now, this.context.location)
    if (name === 'now' || name === 'submit_time') {
      return formatFormulaDateTime(this.now, this.context.location)
    }
    if (name === 'current_user') return this.context.variables?.current_user
    if (name === 'current_user_id') return this.context.variables?.current_user_id
    if (name === 'current_dept') return this.context.variables?.current_dept
    if (name === 'current_dept_id') return this.context.variables?.current_dept_id
    return null
  }
  binary(node: Extract<Node, { type: 'binary' }>): unknown {
    const left = this.evaluate(node.left)
    const right = this.evaluate(node.right)
    if (left == null || right == null) return null
    if (node.operator === '+') {
      const operandTypes = this.context.fieldTypes || {}
      const leftType = inferExpressionType(node.left, operandTypes, [])
      const rightType = inferExpressionType(node.right, operandTypes, [])
      if (!(leftType === 'number' && rightType === 'number')) {
        if (typeof left === 'string') return left + fmt(right)
        if (typeof right === 'string') {
          const numeric = numberRat(left)
          if (numeric) return fmt(numeric) + right
        }
      }
    }
    if (node.operator === '==') return equalValues(left, right, this.context.location)
    if (node.operator === '!=') return !equalValues(left, right, this.context.location)
    if (['>', '>=', '<', '<='].includes(node.operator)) {
      const comparison = compareValues(left, right, this.context.location)
      if (node.operator === '>') return comparison > 0
      if (node.operator === '>=') return comparison >= 0
      if (node.operator === '<') return comparison < 0
      return comparison <= 0
    }
    const leftNumber = coerceNumber(left)
    const rightNumber = coerceNumber(right)
    if (node.operator === '+') return addRat(leftNumber, rightNumber)
    if (node.operator === '-') return subRat(leftNumber, rightNumber)
    if (node.operator === '*') return mulRat(leftNumber, rightNumber)
    if (node.operator === '/') return divRat(leftNumber, rightNumber)
    if (node.operator === '%') {
      if (rightNumber.n === 0n) throw new FormulaError('formula.divide_zero', '除数不能为 0')
      const quotient = rat(leftNumber.n * rightNumber.d, leftNumber.d * rightNumber.n)
      const truncated = quotient.n / quotient.d
      const product = rat(truncated * rightNumber.n, rightNumber.d)
      return checkedRat(leftNumber.n * product.d - product.n * leftNumber.d, leftNumber.d * product.d)
    }
    throw new FormulaError('formula.operator_invalid', `不支持的运算符 ${node.operator}`)
  }
  call(node: Extract<Node, { type: 'call' }>): unknown {
    const name = node.name.toUpperCase()
    if (name === 'IF') {
      const condition = this.evaluate(node.args[0])
      return truth(condition)
        ? this.evaluate(node.args[1])
        : this.evaluate(node.args[2])
    }
    if (name === 'AND') {
      for (const argument of node.args) {
        if (!truth(this.evaluate(argument))) return false
      }
      return true
    }
    if (name === 'OR') {
      for (const argument of node.args) {
        if (truth(this.evaluate(argument))) return true
      }
      return false
    }
    if (name === 'NOT') return !truth(this.evaluate(node.args[0]))
    const values = node.args.map((argument) => this.evaluate(argument))
    return this.applyFunction(name, values)
  }
  applyFunction(name: string, values: unknown[]): unknown {
    if (name === 'COUNT') {
      return rat(BigInt(flattenValues(values, this.budget).filter((value) =>
        value != null && !(typeof value === 'string' && value.trim() === '')).length), 1n)
    }
    if (['SUM', 'AVG', 'MAX', 'MIN'].includes(name)) {
      const numbers: Rat[] = []
      for (const value of flattenValues(values, this.budget)) {
        if (value == null) continue
        const number = numberRat(value)
        if (!number) throw new FormulaError('formula.type_invalid', `${name} 的参数必须为数值`)
        numbers.push(number)
      }
      if (numbers.length === 0) {
        if (name === 'SUM') return rat(0n, 1n)
        return null
      }
      if (name === 'SUM' || name === 'AVG') {
        const total = numbers.reduce((acc, item) => addRat(acc, item), rat(0n, 1n))
        return name === 'AVG' ? divRat(total, { n: BigInt(numbers.length), d: 1n }) : total
      }
      return numbers.reduce((best, item) => {
        const comparison = compareValues(item, best, this.context.location)
        if (name === 'MAX' ? comparison > 0 : comparison < 0) return item
        return best
      })
    }
    if (name === 'ROUND') {
      if (values[0] == null) return null
      const number = numberRat(values[0])
      if (!number) throw new FormulaError('formula.type_invalid', 'ROUND 第一个参数必须为数值')
      const scaleValue = values.length > 1 ? int64Integer(values[1]) : 0n
      if (scaleValue == null) throw new FormulaError('formula.type_invalid', 'ROUND 小数位必须为整数')
      if (scaleValue < -BigInt(MAX_ROUND_SCALE) || scaleValue > BigInt(MAX_ROUND_SCALE)) {
        throw new FormulaError('formula.argument_invalid', 'ROUND 小数位超出允许范围')
      }
      return roundRat(number, Number(scaleValue))
    }
    if (name === 'ABS') {
      if (values[0] == null) return null
      const number = numberRat(values[0])
      if (!number) throw new FormulaError('formula.type_invalid', 'ABS 参数必须为数值')
      return { n: absBig(number.n), d: number.d }
    }
    if (name === 'ISEMPTY') return isEmptyValue(values[0])
    if (name === 'CONCAT') {
      return values.filter((value) => value != null).map((value) => fmt(value)).join('')
    }
    if (name === 'LEFT' || name === 'RIGHT') {
      if (values[0] == null) return null
      const chars = Array.from(fmt(values[0]))
      const count = int64Integer(values[1])
      if (count == null || count < 0) {
        throw new FormulaError('formula.argument_invalid', `${name} 的字符数必须为非负整数`)
      }
      const limit = count > BigInt(chars.length) ? chars.length : Number(count)
      return name === 'LEFT'
        ? chars.slice(0, limit).join('')
        : chars.slice(chars.length - limit).join('')
    }
    if (name === 'LEN') {
      if (values[0] == null) return null
      return rat(BigInt(Array.from(fmt(values[0])).length), 1n)
    }
    if (name === 'TRIM') {
      if (values[0] == null) return null
      return fmt(values[0]).trim()
    }
    if (name === 'TODAY') return formatFormulaDate(this.now, this.context.location)
    if (name === 'NOW') return formatFormulaDateTime(this.now, this.context.location)
    if (name === 'RANGE_START' || name === 'RANGE_END' || name === 'RANGE_DURATION') {
      if (values[0] == null) return null
      if (!Array.isArray(values[0]) || values[0].length !== 2) throw new FormulaError('formula.type_invalid', `${name} 需要日期时间范围字段`)
      if (values[0][0] == null && values[0][1] == null) return null
      const start = parseDateValue(values[0][0], this.context.location)
      const end = parseDateValue(values[0][1], this.context.location)
      if (!start || !end) throw new FormulaError('formula.date_invalid', '日期格式不正确')
      if (end.getTime() < start.getTime()) throw new FormulaError('formula.argument_invalid', '范围结束早于开始')
      if (name === 'RANGE_START') return formatFormulaDateTime(start, this.context.location)
      if (name === 'RANGE_END') return formatFormulaDateTime(end, this.context.location)
      const unit = fmt(values[1]).toLowerCase()
      if (unit === 'day') {
        const first = datePartsInZone(start, this.context.location)
        const last = datePartsInZone(end, this.context.location)
        const days = (utcDateFromParts(last.year, last.month, last.day).getTime() - utcDateFromParts(first.year, first.month, first.day).getTime()) / 86400000
        return rat(BigInt(Math.round(days) + 1), 1n)
      }
      if (unit === 'hour' || unit === 'minute') return rat(BigInt(end.getTime() - start.getTime()), unit === 'hour' ? 3600000n : 60000n)
      throw new FormulaError('formula.argument_invalid', 'RANGE_DURATION 单位只支持 day/hour/minute')
    }
    if (name === 'DATEDIFF') {
      const leftParts = datePartsOfValue(values[0], this.context.location)
      const rightParts = datePartsOfValue(values[1], this.context.location)
      if (!leftParts || !rightParts) throw new FormulaError('formula.date_invalid', '日期格式不正确')
      const unit = values.length > 2 ? fmt(values[2]).toLowerCase() : 'day'
      if (unit === 'month') {
        return rat(BigInt((leftParts.year - rightParts.year) * 12 + leftParts.month - rightParts.month), 1n)
      }
      if (unit === 'year') return rat(BigInt(leftParts.year - rightParts.year), 1n)
      if (unit !== 'day') throw new FormulaError('formula.argument_invalid', 'DATEDIFF 单位只支持 day/month/year')
      const leftDay = utcDateFromParts(leftParts.year, leftParts.month, leftParts.day).getTime()
      const rightDay = utcDateFromParts(rightParts.year, rightParts.month, rightParts.day).getTime()
      return rat(BigInt(Math.round((leftDay - rightDay) / 86400000)), 1n)
    }
    if (name === 'DATEADD') {
      const date = parseDateValue(values[0], this.context.location)
      if (!date) throw new FormulaError('formula.date_invalid', '日期格式不正确')
      const amount = int64Integer(values[1])
      if (amount == null) throw new FormulaError('formula.argument_invalid', 'DATEADD 数量必须为整数')
      const unit = values.length > 2 ? fmt(values[2]).toLowerCase() : 'day'
      if (!['day', 'month', 'year'].includes(unit)) {
        throw new FormulaError('formula.argument_invalid', 'DATEADD 单位只支持 day/month/year')
      }
      const result = addDays(date, amount, unit, this.context.location)
      if (!result) throw new FormulaError('formula.overflow', 'DATEADD 结果超出日期范围')
      return String(values[0]).includes('T')
        ? formatFormulaDateTime(result, this.context.location)
        : formatFormulaDate(result, this.context.location)
    }
    throw new FormulaError('formula.function_unknown', `未知函数 ${name}`)
  }
}

function coerceResult(
  value: unknown,
  type: FormulaResultType,
  scale: number,
  location?: string,
): unknown {
  if (value == null) return null
  if (type === 'number') {
    const number = numberRat(value)
    if (!number) throw new FormulaError('formula.result_type_mismatch', '公式结果无法转换为数值')
    const rounded = roundRat(number, scale)
    const exact = formatRatDecimal(rounded)
    const numeric = Number(exact)
    if (!Number.isFinite(numeric)) {
      throw new FormulaError('formula.overflow', '公式数值超出范围')
    }
    return exact
  }
  if (type === 'string') return fmt(value)
  if (type === 'boolean') return truth(value)
  if (type === 'date' || type === 'datetime') {
    if (!parseDateValue(value, location)) {
      throw new FormulaError('formula.date_invalid', '日期格式不正确')
    }
    return fmt(value)
  }
  return value
}

export function evaluateFormula(config: FormulaConfig, context: FormulaContext): FormulaEvaluation {
  const fieldTypes: Record<string, string> = {
    ...(context.fieldTypes || Object.fromEntries(
      Object.keys(context.values).map((name) => [name, '']),
    )),
  }
  for (const name of Object.keys(context.variables || {})) {
    if (!Object.prototype.hasOwnProperty.call(fieldTypes, name)) {
      fieldTypes[name] = ''
    }
  }
  const issues = validateFormula(config, fieldTypes)
  if (issues.length > 0) {
    const issue = issues[0]
    throw new FormulaError(
      issue.code,
      issue.message,
      issue.position || 0,
      issue.end || issue.position || 0,
    )
  }
  const node = parseExpression(config.expression || '')
  const identifiers: Node[] = []
  collectIdentifierNodes(node, identifiers)
  const dependencies = new Set<string>()
  identifiers.forEach((identifier) => {
    if (identifier.type === 'identifier') dependencies.add(identifier.name)
  })
  const sortedDependencies = Array.from(dependencies).sort()
  for (const dependency of sortedDependencies) validateIdentifier(dependency, fieldTypes)
  let value = new Evaluator(context).evaluate(node)
  if (value == null && config.null_policy === 'zero' && config.result_type === 'number') {
    value = rat(0n, 1n)
  }
  const scale = config.scale ?? 2
  let result: unknown
  try {
    result = coerceResult(value, config.result_type || '', scale, context.location)
  } catch (error) {
    if (error instanceof FormulaError && error.position === 0) {
      error.position = node.position
      error.end = node.end
    }
    throw error
  }
  return {
    value: result,
    type: config.result_type || '',
    dependencies: sortedDependencies,
  }
}

export function formatFormulaValue(value: unknown): string {
  if (value == null) return ''
  if (value && typeof value === 'object' && 'n' in value && 'd' in value) {
    return formatRatDecimal(value as Rat)
  }
  return String(value)
}
