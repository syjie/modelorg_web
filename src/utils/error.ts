// errorMessage 优先使用后端返回的 Error.message，缺失时回退到页面文案。
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
