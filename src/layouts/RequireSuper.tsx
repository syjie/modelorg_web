import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { fetchMe } from '../api/auth'
import { useAuthStore } from '../store/auth'

/** 管理端路由守卫；最终权限仍由后端接口校验。 */
export default function RequireSuper() {
  const location = useLocation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const logout = useAuthStore((state) => state.logout)
  const [checking, setChecking] = useState(!user)

  useEffect(() => {
    if (user) {
      setChecking(false)
      return
    }
    let active = true
    fetchMe()
      .then((account) => {
        if (!active) {
          return
        }
        setUser(account)
        setChecking(false)
      })
      .catch(() => {
        if (!active) {
          return
        }
        logout()
        navigate('/login', { replace: true })
      })
    return () => {
      active = false
    }
  }, [logout, navigate, setUser, user])

  if (checking) {
    return <div className="state-demo">正在检查管理权限…</div>
  }
  if (!user?.is_super) {
    return <Navigate to="/app" state={{ from: location.pathname }} replace />
  }
  return <Outlet />
}
