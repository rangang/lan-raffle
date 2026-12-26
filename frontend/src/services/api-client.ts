/**
 * 后端 HTTP 非 2xx 响应异常，携带状态码便于前端区分鉴权失效与临时网络波动
 */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/**
 * 发起携带 HttpOnly Cookie 的同源/本机 JSON 请求，不在前端存储任何明文密钥
 * @param path 接口路径
 * @param init 请求配置
 * @returns 解析后的响应对象
 */
export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({ detail: response.statusText }))) as {
      detail?: string
    }
    throw new ApiError(errBody.detail || `HTTP ${response.status}`, response.status)
  }
  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}
