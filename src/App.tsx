import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import AdminLayout from './layouts/AdminLayout'
import Dashboard from './pages/Dashboard'
import EntityDesign from './pages/Entity/Design'
import EntityList from './pages/Entity'
import Login from './pages/Login'
import Settings from './pages/Settings'
import RequireAuth from './layouts/RequireAuth'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
          <Route element={<AdminLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/entity" element={<EntityList />} />
            <Route path="/entity/:id" element={<EntityDesign />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
