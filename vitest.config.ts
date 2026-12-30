import { defineConfig } from 'vitest/config'

// 固定测试时区为业务时区，避免在 UTC 机器（如 CI）上时间展示断言因时区不同而失败。
process.env.TZ = 'Asia/Shanghai'

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
