import axios, { type InternalAxiosRequestConfig } from 'axios'
import { setBusinessClock } from '../utils/businessClock'

// 统一响应契约：{code, msg, data}；code=0 成功，非 0 业务错误。
const API_BASE = import.meta.env.VITE_API_BASE || '/api/v1'

const http = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
})

// 文件流接口单独走裸 axios 响应（不拆包），但 token 与 baseURL 仍由本模块统一注入。
const fileHttp = axios.create({
  baseURL: API_BASE,
  timeout: 60000,
})

/** 业务响应错误：保留 code 与 data，供流程设计错误节点定位等场景使用。 */
export class ApiError extends Error {
  readonly code: number
  readonly data: unknown

  constructor(code: number, message: string, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.data = data
  }
}

function attachToken(config: InternalAxiosRequestConfig) {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
}

http.interceptors.request.use(attachToken)
fileHttp.interceptors.request.use(attachToken)

http.interceptors.response.use(
  (resp) => {
    setBusinessClock(
      resp.headers?.['x-business-time'],
      resp.headers?.['x-business-timezone'],
    )
    const body = resp.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) {
        return body.data
      }
      return Promise.reject(
        new ApiError(
          typeof body.code === 'number' ? body.code : 400,
          body.msg || '请求失败',
          body.data,
        ),
      )
    }
    return body
  },
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
    }
    return Promise.reject(error)
  },
)

fileHttp.interceptors.response.use(
  (resp) => resp,
  async (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
    }
    const data: unknown = error.response?.data
    if (data instanceof Blob && (data.type || '').includes('json')) {
      try {
        const body = JSON.parse(await data.text()) as { msg?: string }
        if (body.msg) {
          return Promise.reject(new Error(body.msg))
        }
      } catch {
        // 解析失败时保留原始错误，由调用方统一提示。
      }
    }
    return Promise.reject(error)
  },
)

// downloadFile 请求文件流接口并返回 Blob；业务错误 JSON 会被转换为 Error。
export async function downloadFile(path: string, params?: Record<string, unknown>): Promise<Blob> {
  const resp = await fileHttp.get<Blob>(path, {
    params,
    responseType: 'blob',
  })
  const contentType = String(resp.headers?.['content-type'] || '')
  if (contentType.includes('application/json')) {
    const text = await resp.data.text()
    let msg = '下载失败'
    try {
      const parsed = JSON.parse(text) as { msg?: string }
      if (parsed.msg) {
        msg = parsed.msg
      }
    } catch {
      // 保持默认错误文案。
    }
    throw new Error(msg)
  }
  return resp.data
}

export default http
