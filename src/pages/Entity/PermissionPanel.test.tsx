import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EntityPermissionsDTO } from '../../api/entity'
import { fetchEntityPermissions, saveEntityPermissions } from '../../api/entity'
import PermissionPanel from './PermissionPanel'

vi.mock('../../api/entity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/entity')>()
  return {
    ...actual,
    fetchEntityPermissions: vi.fn(),
    saveEntityPermissions: vi.fn(),
  }
})

const initial: EntityPermissionsDTO = {
  entity_id: 1,
  design_revision: 3,
  field_acl_enabled: false,
  roles: [
    {
      role_id: 2,
      role_name: '测试角色',
      can_view: false,
      can_create: false,
      can_edit: false,
      can_delete: false,
    },
  ],
  acls: [
    {
      role_id: 2,
      role_name: '测试角色',
      can_view: true,
      can_create: false,
      can_edit: true,
      can_delete: false,
    },
  ],
  fields: [{ role_id: 0, field_id: 9, field: 'internal_note', access: 'hidden' }],
  field_permissions: [
    { role_id: 2, field_id: 9, field: 'internal_note', access: 'hidden' },
  ],
  impact: [],
}

describe('实体权限配置', () => {
  beforeEach(() => {
    vi.mocked(fetchEntityPermissions).mockResolvedValue(initial)
    vi.mocked(saveEntityPermissions).mockImplementation(async (_id, payload) => {
      if (payload.dry_run) {
        return {
          ...initial,
          field_acl_enabled: true,
          impact: [
            {
              role_id: 2,
              role_name: '测试角色',
              field_id: 9,
              field: 'internal_note',
              before: 'edit',
              after: 'hidden',
              will_locked: true,
            },
          ],
        }
      }
      return { ...initial, field_acl_enabled: true, design_revision: 4 }
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('启用字段策略前先试算影响，确认后按修订号提交', async () => {
    render(
      <AntdApp>
        <PermissionPanel entityId={1} onChanged={vi.fn()} />
      </AntdApp>,
    )
    expect((await screen.findAllByText('测试角色')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('switch', { name: '启用字段权限策略' }))
    fireEvent.click(screen.getByRole('button', { name: '保存权限' }))

    expect(
      (await screen.findAllByText('启用字段策略将影响 1 项')).length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/internal_note/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '确认启用并保存' }))

    await waitFor(() => expect(saveEntityPermissions).toHaveBeenCalledTimes(2))
    expect(vi.mocked(saveEntityPermissions).mock.calls[0][1]).toMatchObject({
      expected_revision: 3,
      field_acl_enabled: true,
      dry_run: true,
    })
    expect(vi.mocked(saveEntityPermissions).mock.calls[1][1]).toMatchObject({
      expected_revision: 3,
      field_acl_enabled: true,
      dry_run: false,
    })
    await waitFor(() =>
      expect(screen.getByText(/修订号 4/)).toBeTruthy(),
    )
  })

  it('从检查问题进入时高亮并聚焦具体角色和字段行', async () => {
    render(
      <AntdApp>
        <PermissionPanel
          entityId={1}
          focusRoleId={2}
          focusField="internal_note"
          onChanged={vi.fn()}
        />
      </AntdApp>,
    )
    expect((await screen.findAllByText('测试角色')).length).toBeGreaterThan(0)
    await waitFor(() => {
      expect(
        document.querySelector('.permission-field-table tr.is-reference-focus'),
      ).toBeTruthy()
      expect(
        document.querySelector('.permission-role-table tr.is-reference-focus'),
      ).toBeTruthy()
    })
  })

  it('字段编码不可用时仍可按字段 ID 聚焦具体字段行', async () => {
    render(
      <AntdApp>
        <PermissionPanel
          entityId={1}
          focusRoleId={2}
          focusFieldId={9}
          onChanged={vi.fn()}
        />
      </AntdApp>,
    )
    expect((await screen.findAllByText('测试角色')).length).toBeGreaterThan(0)
    await waitFor(() => {
      expect(
        document.querySelector(
          '.permission-field-table tr[data-row-key="9"].is-reference-focus',
        ),
      ).toBeTruthy()
    })
  })

  it('目标字段位于后续分页时自动翻页后再高亮聚焦', async () => {
    const otherRole = { ...initial.acls[0], role_id: 3, role_name: '复核角色' }
    const fields = Array.from({ length: 25 }, (_, index) => ({
      role_id: 0,
      field_id: index + 1,
      field: `field_${index + 1}`,
      access: 'hidden' as const,
    }))
    vi.mocked(fetchEntityPermissions).mockResolvedValue({
      ...initial,
      fields,
      roles: [...initial.roles, otherRole],
      acls: [...initial.acls, otherRole],
      field_acl_enabled: true,
      field_permissions: fields.map((field) => ({
        ...field,
        role_id: 2,
      })),
    })
    render(
      <AntdApp>
        <PermissionPanel
          entityId={1}
          focusRoleId={3}
          focusFieldId={25}
          onChanged={vi.fn()}
        />
      </AntdApp>,
    )
    await waitFor(() => {
      expect(
        document.querySelector(
          '.permission-field-table tr[data-row-key="25"].is-reference-focus',
        ),
      ).toBeTruthy()
    })
    const row = document.querySelector('.permission-field-table tr[data-row-key="25"]')!
    expect(document.activeElement).toBe(row.querySelectorAll('input')[1])
    fireEvent.click(document.querySelector('.permission-field-table .ant-pagination-item-1')!)
    await waitFor(() => expect(document.querySelector('.permission-field-table tr[data-row-key="1"]')).toBeTruthy())
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    expect(document.querySelector('.permission-field-table tr[data-row-key="1"]')).toBeTruthy()
  })

  it('移除最后一条角色限制时同步停用字段策略', async () => {
    vi.mocked(fetchEntityPermissions).mockResolvedValue({
      ...initial,
      field_acl_enabled: true,
    })
    render(
      <AntdApp>
        <PermissionPanel entityId={1} onChanged={vi.fn()} />
      </AntdApp>,
    )
    expect((await screen.findAllByText('测试角色')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /移除限制/ }))
    expect(screen.getByRole('switch', { name: '启用字段权限策略' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '保存权限' }))
    expect((await screen.findAllByText('移除最后一条角色限制并停用字段策略？')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '确认移除并停用' }))
    await waitFor(() => expect(saveEntityPermissions).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveEntityPermissions).mock.calls[0][1]).toMatchObject({
      field_acl_enabled: false,
      acls: [],
      field_permissions: [],
      dry_run: false,
    })
  })

  it('没有角色限制时不能启用字段策略', async () => {
    vi.mocked(fetchEntityPermissions).mockResolvedValue({
      ...initial,
      acls: [],
      field_permissions: [],
    })
    render(
      <AntdApp>
        <PermissionPanel entityId={1} onChanged={vi.fn()} />
      </AntdApp>,
    )
    expect(await screen.findByText('字段策略需要至少一条角色操作权限，请先配置角色后再启用。')).toBeTruthy()
    expect(screen.getByRole('switch', { name: '启用字段权限策略' }).hasAttribute('disabled')).toBe(true)
  })
})
