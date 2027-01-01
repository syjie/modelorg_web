import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'

import AppLayout from './layouts/AppLayout'
import ManagementLayout from './layouts/ManagementLayout'
import RequireAuth from './layouts/RequireAuth'
import RequireSuper from './layouts/RequireSuper'
import EntityRecords from './pages/App/EntityRecords'
import FlowCatalog from './pages/App/FlowCatalog'
import Dashboard from './pages/Dashboard'
import DefinitionImport from './pages/Entity/DefinitionImport'
import EntityDesign from './pages/Entity/Design'
import EntityCanvas from './pages/Entity/EntityCanvas'
import EntityFields from './pages/Entity/Fields'
import EntityList from './pages/Entity'
import EntityTemplates from './pages/Entity/Templates'
import FlowList from './pages/Flow'
import FlowDesign from './pages/Flow/Design'
import FlowStart from './pages/Flow/Start'
import InstanceDetail from './pages/Instance/Detail'
import Login from './pages/Login'
import MessageCenter from './pages/Message'
import Settings from './pages/Settings'
import SystemDepts from './pages/System/Depts'
import SystemLogs from './pages/System/Logs'
import SystemMenus from './pages/System/Menus'
import SystemRoles from './pages/System/Roles'
import SystemUsers from './pages/System/Users'
import TaskWorkbench from './pages/Task'

function EntityDesignRoute() {
  const { search } = useLocation()
  return new URLSearchParams(search).get('legacy') === '1' ? <EntityDesign /> : <EntityCanvas />
}

function EntityFieldsRoute() {
  const { id = '' } = useParams()
  const { search } = useLocation()
  const query = new URLSearchParams(search)
  return query.get('legacy') === '1'
    ? <EntityFields />
    : <Navigate to={{ pathname: '/admin/entities/' + encodeURIComponent(id), search }} replace />
}

function LegacyEntityDesignRedirect() {
  const { id = '' } = useParams()
  const { search } = useLocation()
  return <Navigate to={{ pathname: `/admin/entities/${encodeURIComponent(id)}`, search }} replace />
}

function LegacyFlowDesignRedirect() {
  const { id = '' } = useParams()
  const { search } = useLocation()
  return <Navigate to={{ pathname: `/admin/flows/${encodeURIComponent(id)}`, search }} replace />
}

function LegacyFlowStartRedirect() {
  const { id = '' } = useParams()
  return <Navigate to={`/app/flows/${id}/start`} replace />
}

function LegacyInstanceRedirect() {
  const { id = '' } = useParams()
  return <Navigate to={`/app/instances/${id}`} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="entities/:id" element={<EntityRecords />} />
            <Route path="flows" element={<FlowCatalog />} />
            <Route path="flows/:id/start" element={<FlowStart />} />
            <Route path="tasks" element={<TaskWorkbench />} />
            <Route path="instances/:id" element={<InstanceDetail />} />
            <Route path="messages" element={<MessageCenter />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          <Route path="/admin" element={<RequireSuper />}>
            <Route path="entities/import" element={<DefinitionImport />} />
            <Route element={<ManagementLayout />}>
              <Route index element={<Navigate to="entities" replace />} />
              <Route path="entities" element={<EntityList />} />
              <Route path="entity-templates" element={<EntityTemplates />} />
              <Route path="entities/:id" element={<EntityDesignRoute />} />
              <Route path="entities/:id/fields" element={<EntityFieldsRoute />} />
              <Route path="flows" element={<FlowList />} />
              <Route path="flows/:id" element={<FlowDesign />} />
              <Route path="system" element={<Navigate to="users" replace />} />
              <Route path="system/users" element={<SystemUsers />} />
              <Route path="system/depts" element={<SystemDepts />} />
              <Route path="system/roles" element={<SystemRoles />} />
              <Route path="system/menus" element={<SystemMenus />} />
              <Route path="system/logs" element={<SystemLogs />} />
            </Route>
          </Route>

          <Route path="/entity" element={<Navigate to="/admin/entities" replace />} />
          <Route path="/entity/:id" element={<LegacyEntityDesignRedirect />} />
          <Route path="/entity/:id/fields" element={<EntityFieldsRoute />} />
          <Route path="/flows" element={<Navigate to="/admin/flows" replace />} />
          <Route path="/flows/:id" element={<LegacyFlowDesignRedirect />} />
          <Route path="/flows/:id/start" element={<LegacyFlowStartRedirect />} />
          <Route path="/tasks" element={<Navigate to="/app/tasks" replace />} />
          <Route path="/instances/:id" element={<LegacyInstanceRedirect />} />
          <Route path="/messages" element={<Navigate to="/app/messages" replace />} />
          <Route path="/settings" element={<Navigate to="/app/settings" replace />} />
          <Route path="/system" element={<Navigate to="/admin/system/users" replace />} />
          <Route path="/system/users" element={<Navigate to="/admin/system/users" replace />} />
          <Route path="/system/depts" element={<Navigate to="/admin/system/depts" replace />} />
          <Route path="/system/roles" element={<Navigate to="/admin/system/roles" replace />} />
          <Route path="/system/menus" element={<Navigate to="/admin/system/menus" replace />} />
          <Route path="/system/logs" element={<Navigate to="/admin/system/logs" replace />} />
        </Route>
        <Route path="/" element={<Navigate to="/app" replace />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
