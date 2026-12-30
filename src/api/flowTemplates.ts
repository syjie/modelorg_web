import http from './http'
import type { DesignRule } from '../types/rules'
import type { ProcessFormRule } from '../types/process'
import type { FlowGraphNode } from '../utils/process/flowDesign'
import type { FormLayoutNode } from '../utils/process/formLayout'

export type TemplateKind = 'fields' | 'layout' | 'nodes' | 'branch'
export type FormFragment = {
  field: string
  fields: ProcessFormRule[]
  layout?: FormLayoutNode
  rules: DesignRule[]
  formulas: Record<string, unknown>[]
}
export type Fragment = { items: FormFragment[] | FlowGraphNode[] }
export type FlowTemplate = {
  id: number
  name: string
  kind: TemplateKind
  role_ids_json: number[]
  revision: number
  create_uid: number
  disabled: boolean
}
export type TemplateVersion = FlowTemplate & {
  revisions: number[]
  version: { revision: number; definition_json: Fragment }
}
export type TemplateInput = Omit<FlowTemplate, 'id' | 'create_uid'> & { definition_json: Fragment }

const resource = '/admin/flows/templates'
export const listTemplates = (): Promise<FlowTemplate[]> => http.get(resource)
export const getTemplate = (id: number, revision: number): Promise<TemplateVersion> =>
  http.get(resource + '/' + id, { params: { revision } })
export const saveTemplate = (id: number, input: TemplateInput): Promise<FlowTemplate> =>
  id ? http.put(resource + '/' + id, input) : http.post(resource, input)
export const copyTemplate = (id: number, revision: number, name: string): Promise<FlowTemplate> =>
  http.post(resource + '/' + id + '/copy', { revision, name })
