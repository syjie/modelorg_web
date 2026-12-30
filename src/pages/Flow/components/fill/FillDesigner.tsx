import { useEffect, useState } from 'react'
import { Alert, Checkbox, DatePicker, Input, InputNumber, Radio, Select, Switch } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'

import type { DeptOption, UserOption } from '../../../../api/system'
import Icon, { type IconName } from '../../../../components/icons'
import type {
  FillAssignee,
  FillConfig,
  FillNotificationMethod,
  FillPersonnelConfig,
  FillSubmitSystemPage,
} from '../../../../types/process'
import { validateFillConfig } from '../../../../utils/process/flowDesign'
import AssigneeSelect from '../AssigneeSelect'

type FillMenuKey =
  | 'personnel'
  | 'fillSettings'
  | 'submitSettings'
  | 'printSettings'
  | 'remindSettings'
  | 'advancedSettings'

type AssigneeListKey =
  | 'scopeAssigneeList'
  | 'defaultRelevantAssigneeList'
  | 'detailViewAssigneeList'
  | 'appDetailDownloadAssigneeList'

interface FillDesignerProps {
  value: FillConfig
  onChange: (next: FillConfig) => void
  users: UserOption[]
  depts: DeptOption[]
  disabled?: boolean
  focusPath?: string
}

const MENU_ITEMS: Array<{ key: FillMenuKey; label: string; hint: string; icon: IconName }> = [
  { key: 'personnel', label: '人员权限', hint: '填单范围、相关人与明细权限', icon: 'person' },
  { key: 'fillSettings', label: '填写设置', hint: '有效时间、次数与限制', icon: 'description' },
  { key: 'submitSettings', label: '数据提交', hint: '提交后的提示与跳转', icon: 'send' },
  { key: 'printSettings', label: '打印设置', hint: '应用端明细打印', icon: 'download' },
  { key: 'remindSettings', label: '提醒设置', hint: '通知方式与相关人提醒', icon: 'notifications' },
  { key: 'advancedSettings', label: '高级设置', hint: '转发、已阅、关闭与复制', icon: 'settings' },
]

const SYSTEM_PAGE_OPTIONS: Array<{ value: FillSubmitSystemPage; label: string; description: string }> = [
  { value: 'home', label: '首页', description: '返回应用首页' },
  { value: 'todo', label: '待办', description: '进入我的待办列表' },
  { value: 'submitted', label: '我提交的', description: '查看我提交的表单' },
  { value: 'quickStart', label: '快速发起', description: '返回快速发起入口' },
  { value: 'fillPage', label: '填单页', description: '返回当前表单填单页' },
  { value: 'formDetail', label: '表单详情', description: '打开本次提交的表单详情' },
]

const NOTIFICATION_OPTIONS: Array<{ label: string; value: FillNotificationMethod }> = [
  { label: '站内信', value: 'site' },
  { label: '企业微信', value: 'wecom' },
  { label: '邮箱', value: 'email' },
]

const FILL_TIME_OPTIONS = [
  { value: 'none', label: '不限制' },
  { value: 'day', label: '按天' },
  { value: 'week', label: '按周' },
  { value: 'month', label: '按月' },
]

const toNumericIds = (list: FillAssignee[], type: 1 | 4): number[] =>
  Array.from(
    new Set(
      list
        .filter((item) => item.type === type)
        .map((item) => Number(item.targetId))
        .filter((item) => Number.isInteger(item) && item > 0),
    ),
  )

const withAssigneeList = (
  personnel: FillPersonnelConfig,
  listKey: AssigneeListKey,
  list: FillAssignee[],
): FillPersonnelConfig => {
  const userIds = toNumericIds(list, 1)
  const departmentIds = toNumericIds(list, 4)
  if (listKey === 'scopeAssigneeList') {
    return {
      ...personnel,
      scopeAssigneeList: list,
      scopeUserIds: userIds,
      scopeDepartmentIds: departmentIds,
    }
  }
  if (listKey === 'defaultRelevantAssigneeList') {
    return {
      ...personnel,
      defaultRelevantAssigneeList: list,
      defaultRelevantUserIds: userIds,
      defaultRelevantDepartmentIds: departmentIds,
    }
  }
  if (listKey === 'detailViewAssigneeList') {
    return {
      ...personnel,
      detailViewAssigneeList: list,
      detailViewUserIds: userIds,
      detailViewDepartmentIds: departmentIds,
    }
  }
  return {
    ...personnel,
    appDetailDownloadAssigneeList: list,
    appDetailDownloadUserIds: userIds,
    appDetailDownloadDepartmentIds: departmentIds,
  }
}

/** 填单设置：人员权限、填写限制、数据提交、打印、提醒与高级设置 */
export default function FillDesigner({
  value,
  onChange,
  users,
  depts,
  disabled = false,
  focusPath,
}: FillDesignerProps) {
  const [activeMenu, setActiveMenu] = useState<FillMenuKey>('personnel')
  const focusMenu = (path?: string): FillMenuKey => {
    if (path?.includes('fillSettings')) return 'fillSettings'
    if (path?.includes('submitSettings')) return 'submitSettings'
    if (path?.includes('printSettings')) return 'printSettings'
    if (path?.includes('remindSettings')) return 'remindSettings'
    if (path?.includes('advancedSettings')) return 'advancedSettings'
    return 'personnel'
  }

  useEffect(() => {
    if (!focusPath) return
    const menu = focusMenu(focusPath)
    setActiveMenu(menu)
    const frame = window.requestAnimationFrame(() => {
      const target =
        [...document.querySelectorAll<HTMLElement>('[data-fill-field]')].find(
          (element) => element.dataset.fillField === focusPath,
        ) ||
        [...document.querySelectorAll<HTMLElement>('[data-fill-section]')].find(
          (element) => element.dataset.fillSection === menu,
        )
      if (!target) return
      target.classList.add('is-focus-target')
      target.tabIndex = -1
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      const focusable = target.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable) focusable.focus()
      else target.focus()
      window.setTimeout(() => target.classList.remove('is-focus-target'), 1600)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [focusPath])

  const update = (next: FillConfig) => {
    if (!disabled) {
      onChange(next)
    }
  }

  const updatePersonnel = (next: FillPersonnelConfig) => {
    update({ ...value, personnel: next })
  }

  const updateFillSettings = (patch: Partial<FillConfig['fillSettings']>) => {
    update({ ...value, fillSettings: { ...value.fillSettings, ...patch } })
  }

  const updateRestrictions = (patch: Partial<FillConfig['fillSettings']['restrictions']>) => {
    updateFillSettings({
      restrictions: { ...value.fillSettings.restrictions, ...patch },
    })
  }

  const updateSubmitSettings = (patch: Partial<FillConfig['submitSettings']>) => {
    update({ ...value, submitSettings: { ...value.submitSettings, ...patch } })
  }

  const updateRemindSettings = (patch: Partial<FillConfig['remindSettings']>) => {
    update({ ...value, remindSettings: { ...value.remindSettings, ...patch } })
  }

  const updateAdvancedSettings = (patch: Partial<FillConfig['advancedSettings']>) => {
    update({ ...value, advancedSettings: { ...value.advancedSettings, ...patch } })
  }

  const errors = validateFillConfig(value)
  const activeMeta = MENU_ITEMS.find((item) => item.key === activeMenu) || MENU_ITEMS[0]

  return (
    <div className="fill-designer">
      <aside className="fill-side">
        <div className="fill-side-title">填单设置</div>
        <nav className="fill-menu">
          {MENU_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              data-fill-section={item.key}
              className={`fill-menu-item${activeMenu === item.key ? ' is-active' : ''}`}
              onClick={() => setActiveMenu(item.key)}
            >
              <span className="fill-menu-icon">
                <Icon name={item.icon} size={17} />
              </span>
              <span className="fill-menu-text">
                <span className="fill-menu-label">{item.label}</span>
                <span className="fill-menu-hint">{item.hint}</span>
              </span>
            </button>
          ))}
        </nav>
        {errors.length > 0 && (
          <div className="fill-side-errors">
            <Alert
              type="warning"
              showIcon
              message={`还有 ${errors.length} 项需要完善`}
              description={errors[0]}
            />
          </div>
        )}
      </aside>

      <main className="fill-main">
        <div className="fill-main-head">
          <div>
            <h3>{activeMeta.label}</h3>
            <p>{activeMeta.hint}</p>
          </div>
          {disabled && <span className="fill-readonly-tag">只读</span>}
        </div>
        <div className="fill-main-body">
          {activeMenu === 'personnel' && (
            <PersonnelPanel
              value={value.personnel}
              disabled={disabled}
              users={users}
              depts={depts}
              onChange={updatePersonnel}
            />
          )}
          {activeMenu === 'fillSettings' && (
            <FillSettingsPanel
              value={value.fillSettings}
              disabled={disabled}
              onChange={updateFillSettings}
              onRestrictionsChange={updateRestrictions}
            />
          )}
          {activeMenu === 'submitSettings' && (
            <SubmitSettingsPanel
              value={value.submitSettings}
              disabled={disabled}
              onChange={updateSubmitSettings}
            />
          )}
          {activeMenu === 'printSettings' && (
            <PrintSettingsPanel
              value={value.printSettings}
              disabled={disabled}
              onChange={(next) => update({ ...value, printSettings: next })}
            />
          )}
          {activeMenu === 'remindSettings' && (
            <RemindSettingsPanel
              value={value.remindSettings}
              disabled={disabled}
              onChange={updateRemindSettings}
            />
          )}
          {activeMenu === 'advancedSettings' && (
            <AdvancedSettingsPanel
              value={value.advancedSettings}
              disabled={disabled}
              onChange={updateAdvancedSettings}
            />
          )}
        </div>
      </main>
    </div>
  )
}

function PersonnelPanel({
  value,
  disabled,
  users,
  depts,
  onChange,
}: {
  value: FillPersonnelConfig
  disabled: boolean
  users: UserOption[]
  depts: DeptOption[]
  onChange: (next: FillPersonnelConfig) => void
}) {
  const directory = { users, depts }
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>填单范围</h4>
          <span>控制哪些成员可以在应用端或分享链接中填写此表单</span>
        </div>
        <Radio.Group
          disabled={disabled}
          value={value.scope}
          onChange={(event) =>
            onChange({ ...value, scope: event.target.value === 'specific' ? 'specific' : 'all' })
          }
        >
          <Radio value="all">所有人</Radio>
          <Radio value="specific">特定对象</Radio>
        </Radio.Group>
        {value.scope === 'specific' && (
          <div
            className="fill-sub-field"
            data-fill-field="fill_json.personnel.scopeAssigneeList"
          >
            <label className="fill-field-label">允许填写的成员 / 部门</label>
            <AssigneeSelect
              ariaLabel="填单范围成员"
              directory={directory}
              types={[1, 4]}
              disabled={disabled}
              value={value.scopeAssigneeList}
              placeholder="请选择成员或部门"
              onChange={(list) => onChange(withAssigneeList(value, 'scopeAssigneeList', list))}
            />
            <div className="fill-hint">至少选择一名成员或一个部门</div>
          </div>
        )}
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>相关人</h4>
          <span>相关人可查看与其相关的表单明细，并接收后续通知</span>
        </div>
        <Checkbox
          disabled={disabled}
          checked={value.enableRelevant}
          onChange={(event) => onChange({ ...value, enableRelevant: event.target.checked })}
        >
          启用相关人
        </Checkbox>
        <div className="fill-checkbox-stack">
          <Checkbox
            disabled={disabled || !value.enableRelevant}
            checked={value.allowFreeSelectRelevant}
            onChange={(event) =>
              onChange({ ...value, allowFreeSelectRelevant: event.target.checked })
            }
          >
            填单人可以自由选择相关人
          </Checkbox>
        </div>
        {value.enableRelevant && (
          <div className="fill-sub-field">
            <label className="fill-field-label">默认相关人</label>
            <AssigneeSelect
              ariaLabel="默认相关人"
              directory={directory}
              types={[1, 4]}
              disabled={disabled}
              value={value.defaultRelevantAssigneeList}
              placeholder="选择默认相关人"
              onChange={(list) =>
                onChange(withAssigneeList(value, 'defaultRelevantAssigneeList', list))
              }
            />
            <div className="fill-hint">默认相关人不超过 500 人（含部门人数）</div>
          </div>
        )}
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>明细查看权限</h4>
          <span>控制谁可以查看本表单产生的全部明细数据</span>
        </div>
        <Radio.Group
          className="fill-radio-stack"
          disabled={disabled}
          value={value.detailView}
          onChange={(event) =>
            onChange({
              ...value,
              detailView:
                event.target.value === 'all' || event.target.value === 'specific'
                  ? event.target.value
                  : 'disabled',
            })
          }
        >
          <Radio value="disabled">不启用（仅填单对象可查看与自己相关的明细）</Radio>
          <Radio value="all">所有人（通讯录所有成员可查看全部明细）</Radio>
          <Radio value="specific">特定成员</Radio>
        </Radio.Group>
        {value.detailView === 'specific' && (
          <div
            className="fill-sub-field"
            data-fill-field="fill_json.personnel.detailViewAssigneeList"
          >
            <label className="fill-field-label">允许查看明细的成员 / 部门</label>
            <AssigneeSelect
              ariaLabel="明细查看成员"
              directory={directory}
              types={[1, 4]}
              disabled={disabled}
              value={value.detailViewAssigneeList}
              placeholder="请选择成员或部门"
              onChange={(list) =>
                onChange(withAssigneeList(value, 'detailViewAssigneeList', list))
              }
            />
          </div>
        )}
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>应用端能力</h4>
          <span>控制应用端明细下载与数据报表入口</span>
        </div>
        <Checkbox
          disabled={disabled}
          checked={value.appDetailDownload}
          onChange={(event) => onChange({ ...value, appDetailDownload: event.target.checked })}
        >
          启用应用端明细下载
        </Checkbox>
        {value.appDetailDownload && (
          <div
            className="fill-sub-field"
            data-fill-field="fill_json.personnel.appDetailDownloadAssigneeList"
          >
            <Radio.Group
              disabled={disabled}
              value={value.appDetailDownloadScope}
              onChange={(event) =>
                onChange({
                  ...value,
                  appDetailDownloadScope: event.target.value === 'specific' ? 'specific' : 'all',
                })
              }
            >
              <Radio value="all">所有人</Radio>
              <Radio value="specific">特定成员</Radio>
            </Radio.Group>
            {value.appDetailDownloadScope === 'specific' && (
              <AssigneeSelect
                ariaLabel="下载权限成员"
                directory={directory}
                types={[1, 4]}
                disabled={disabled}
                value={value.appDetailDownloadAssigneeList}
                placeholder="请选择成员或部门"
                onChange={(list) =>
                  onChange(withAssigneeList(value, 'appDetailDownloadAssigneeList', list))
                }
              />
            )}
          </div>
        )}
        <div className="fill-checkbox-stack">
          <Checkbox
            disabled={disabled}
            checked={value.appDataReport}
            onChange={(event) => onChange({ ...value, appDataReport: event.target.checked })}
          >
            启用应用端数据报表
          </Checkbox>
        </div>
      </section>
    </div>
  )
}

function FillSettingsPanel({
  value,
  disabled,
  onChange,
  onRestrictionsChange,
}: {
  value: FillConfig['fillSettings']
  disabled: boolean
  onChange: (patch: Partial<FillConfig['fillSettings']>) => void
  onRestrictionsChange: (patch: Partial<FillConfig['fillSettings']['restrictions']>) => void
}) {
  const rangeValue: [Dayjs, Dayjs] | null =
    value.effectiveTime && value.effectiveTime[0] && value.effectiveTime[1]
      ? [dayjs(value.effectiveTime[0]), dayjs(value.effectiveTime[1])]
      : null
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>有效时间范围</h4>
          <span>超过有效期的表单将无法继续填写，留空表示长期有效</span>
        </div>
        <DatePicker.RangePicker
          showTime
          allowClear
          disabled={disabled}
          style={{ width: 420, maxWidth: '100%' }}
          value={rangeValue}
          placeholder={['开始时间', '结束时间']}
          format="YYYY-MM-DD HH:mm:ss"
          onChange={(dates) => {
            if (dates && dates[0] && dates[1]) {
              onChange({
                effectiveTime: [
                  dates[0].format('YYYY-MM-DD HH:mm:ss'),
                  dates[1].format('YYYY-MM-DD HH:mm:ss'),
                ],
              })
            } else {
              onChange({ effectiveTime: null })
            }
          }}
        />
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>填写次数限制</h4>
          <span>数值为 0 表示不限制次数</span>
        </div>
        <div className="fill-form-row">
          <label className="fill-form-label">填写时限</label>
          <Select
            aria-label="填写时限"
            disabled={disabled}
            style={{ width: 220 }}
            value={value.fillTimeLimit}
            options={FILL_TIME_OPTIONS}
            onChange={(next) => onChange({ fillTimeLimit: next })}
          />
        </div>
        <div className="fill-form-grid">
          <div
            className="fill-form-row"
            data-fill-field="fill_json.fillSettings.totalCount"
          >
            <label className="fill-form-label">总次数</label>
            <InputNumber
              aria-label="总次数"
              min={0}
              precision={0}
              disabled={disabled}
              value={value.totalCount}
              onChange={(next) => onChange({ totalCount: Number(next ?? 0) })}
            />
          </div>
          <div
            className="fill-form-row"
            data-fill-field="fill_json.fillSettings.perUserLimit"
          >
            <label className="fill-form-label">每人次数</label>
            <InputNumber
              aria-label="每人次数"
              min={0}
              precision={0}
              disabled={disabled}
              value={value.perUserLimit}
              onChange={(next) => onChange({ perUserLimit: Number(next ?? 0) })}
            />
          </div>
          <div
            className="fill-form-row"
            data-fill-field="fill_json.fillSettings.dailyLimit"
          >
            <label className="fill-form-label">每日次数</label>
            <InputNumber
              aria-label="每日次数"
              min={0}
              precision={0}
              disabled={disabled}
              value={value.dailyLimit}
              onChange={(next) => onChange({ dailyLimit: Number(next ?? 0) })}
            />
          </div>
          <div className="fill-form-row">
            <label className="fill-form-label">每日次数单位</label>
            <Input
              aria-label="每日次数单位"
              disabled={disabled}
              value={value.dailyLimitUnit}
              placeholder="day"
              onChange={(event) => onChange({ dailyLimitUnit: event.target.value })}
            />
          </div>
        </div>
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>填写行为限制</h4>
          <span>控制草稿、相册上传、水印、删除和匿名提交行为</span>
        </div>
        <div className="fill-checkbox-stack">
          <Checkbox
            disabled={disabled}
            checked={value.restrictions.allowDraft}
            onChange={(event) => onRestrictionsChange({ allowDraft: event.target.checked })}
          >
            允许保存草稿
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={value.restrictions.allowAlbumUpload}
            onChange={(event) =>
              onRestrictionsChange({ allowAlbumUpload: event.target.checked })
            }
          >
            允许通过手机相册上传图片
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={value.restrictions.imageWatermark}
            onChange={(event) => onRestrictionsChange({ imageWatermark: event.target.checked })}
          >
            图片添加水印
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={value.restrictions.allowDeleteSubmitted}
            onChange={(event) =>
              onRestrictionsChange({ allowDeleteSubmitted: event.target.checked })
            }
          >
            允许填单人删除已提交的数据
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={value.restrictions.allowAnonymous}
            onChange={(event) => onRestrictionsChange({ allowAnonymous: event.target.checked })}
          >
            允许匿名填写
          </Checkbox>
        </div>
      </section>
    </div>
  )
}

function SubmitSettingsPanel({
  value,
  disabled,
  onChange,
}: {
  value: FillConfig['submitSettings']
  disabled: boolean
  onChange: (patch: Partial<FillConfig['submitSettings']>) => void
}) {
  const urlInvalid =
    value.redirectType === 'url' &&
    Boolean(value.redirectUrl.trim()) &&
    !/^https?:\/\//i.test(value.redirectUrl.trim())
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>提交后提示页面</h4>
          <span>设置填单人提交成功后看到的页面</span>
        </div>
        <Radio.Group
          disabled={disabled}
          value={value.redirectType}
          onChange={(event) =>
            onChange({ redirectType: event.target.value === 'url' ? 'url' : 'system' })
          }
        >
          <Radio value="system">系统页面</Radio>
          <Radio value="url">其他网页</Radio>
        </Radio.Group>
        {value.redirectType === 'system' && (
          <div className="fill-sub-field">
            <label className="fill-field-label">系统页面</label>
            <Select
              aria-label="系统页面"
              disabled={disabled}
              style={{ width: 320 }}
              value={value.systemPage}
              options={SYSTEM_PAGE_OPTIONS.map((item) => ({
                value: item.value,
                label: `${item.label} - ${item.description}`,
              }))}
              onChange={(next) => onChange({ systemPage: next })}
            />
          </div>
        )}
        {value.redirectType === 'url' && (
          <div
            className="fill-sub-field"
            data-fill-field="fill_json.submitSettings.redirectUrl"
          >
            <label className="fill-field-label">网页地址</label>
            <Input
              aria-label="网页地址"
              disabled={disabled}
              status={urlInvalid ? 'error' : undefined}
              style={{ width: 480, maxWidth: '100%' }}
              placeholder="https://example.com/result"
              value={value.redirectUrl}
              onChange={(event) => onChange({ redirectUrl: event.target.value })}
            />
            {urlInvalid ? (
              <div className="fill-error-text">网页地址需以 http:// 或 https:// 开头</div>
            ) : (
              <div className="fill-hint">提交成功后将跳转到该地址</div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function PrintSettingsPanel({
  value,
  disabled,
  onChange,
}: {
  value: FillConfig['printSettings']
  disabled: boolean
  onChange: (next: FillConfig['printSettings']) => void
}) {
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>应用端明细打印</h4>
          <span>开启后可在应用端详情中打印和下载 PDF</span>
        </div>
        <div className="fill-switch-row">
          <span>启用应用端明细打印</span>
          <Switch
            disabled={disabled}
            checked={value.enableAppDetailPrint}
            onChange={(checked) => onChange({ enableAppDetailPrint: checked })}
          />
        </div>
      </section>
    </div>
  )
}

function RemindSettingsPanel({
  value,
  disabled,
  onChange,
}: {
  value: FillConfig['remindSettings']
  disabled: boolean
  onChange: (patch: Partial<FillConfig['remindSettings']>) => void
}) {
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>通知方式</h4>
          <span>选择系统发送提醒时使用的渠道</span>
        </div>
        <Checkbox.Group
          disabled={disabled}
          value={value.notificationMethods}
          options={NOTIFICATION_OPTIONS}
          onChange={(methods) => {
            const selected = methods.map(String)
            const next = NOTIFICATION_OPTIONS.map((item) => item.value).filter((method) =>
              selected.includes(method),
            )
            onChange({ notificationMethods: next })
          }}
        />
      </section>

      <section className="fill-section">
        <div className="fill-section-head">
          <h4>相关人通知</h4>
          <span>控制表单流转过程中何时通知相关人</span>
        </div>
        <div className="fill-checkbox-stack">
          <Checkbox
            disabled={disabled}
            checked={value.notifyRelevantOnSubmit}
            onChange={(event) =>
              onChange({ notifyRelevantOnSubmit: event.target.checked })
            }
          >
            填单人员填单时通知相关人
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={value.notifyRelevantOnApproved}
            onChange={(event) =>
              onChange({ notifyRelevantOnApproved: event.target.checked })
            }
          >
            表单审批通过或任务完成时通知相关人
          </Checkbox>
        </div>
      </section>
    </div>
  )
}

function AdvancedSettingsPanel({
  value,
  disabled,
  onChange,
}: {
  value: FillConfig['advancedSettings']
  disabled: boolean
  onChange: (patch: Partial<FillConfig['advancedSettings']>) => void
}) {
  const items: Array<{
    key: keyof FillConfig['advancedSettings']
    label: string
    description: string
  }> = [
    {
      key: 'allowMentionToAddRelevant',
      label: '允许通过评论 @ 人添加相关人',
      description: '评论中 @ 的成员将自动成为当前表单的相关人',
    },
    {
      key: 'showReadRecords',
      label: '表单详情显示人员已阅记录',
      description: '在详情页展示哪些成员已查看过该表单',
    },
    {
      key: 'allowSubmitterClosePending',
      label: '提单人可以关闭未审批的表单',
      description: '允许流程发起人在审批完成前主动关闭流程',
    },
    {
      key: 'allowSubmitterCopyForm',
      label: '提单人可以在应用端详情中复制表单',
      description: '允许发起人复制当前表单内容创建新记录',
    },
  ]
  return (
    <div className="fill-panel-content">
      <section className="fill-section">
        <div className="fill-section-head">
          <h4>流程协作控制</h4>
          <span>以下开关会直接影响应用端的交互行为</span>
        </div>
        <div className="fill-advanced-list">
          {items.map((item) => (
            <div key={item.key} className="fill-advanced-item">
              <div>
                <div className="fill-advanced-label">{item.label}</div>
                <div className="fill-advanced-desc">{item.description}</div>
              </div>
              <Switch
                disabled={disabled}
                checked={value[item.key]}
                onChange={(checked) => onChange({ [item.key]: checked })}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
