import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  query: {},
  status: 200,
}))

vi.mock('h3', () => ({
  getQuery: vi.fn(() => state.query),
  readMultipartFormData: vi.fn(async () => []),
  setHeader: vi.fn(),
  setResponseStatus: vi.fn((_, code) => { state.status = code }),
  sendStream: vi.fn(),
}))
vi.mock('../../server/utils/auth.ts', () => ({
  getAuthSession: vi.fn(async () => ({ session: { userId: 2, userName: 'user', roles: [], permissions: [] } })),
}))
vi.mock('../../server/utils/runtime.ts', () => ({
  getNitroServerConfig: vi.fn(() => ({ profilePath: '/tmp/ctk-test-profile' })),
}))
vi.mock('../../server/utils/mysql.ts', () => ({
  getMysqlPool: vi.fn(() => ({ execute: vi.fn() })),
  mysqlQueryOptions: vi.fn((sql) => ({ sql })),
}))

describe('common-files private path guard', () => {
  beforeEach(() => {
    state.query = {}
    state.status = 200
  })

  it.each([
    'private/sample-progress/secret.pdf',
    '/profile/private/sample-progress/secret.pdf',
    'upload/PRIVATE/secret.pdf',
    'private\\sample-progress\\secret.pdf',
    '%70rivate/sample-progress/secret.pdf',
    'private%2Fsample-progress%2Fsecret.pdf',
    '%E0%A4%A', // malformed URI encoding fails closed
  ])('blocks %s on downloadCommonFile and downloadResource with 403', async (target) => {
    const { downloadCommonFile, downloadResource } = await import('../../server/utils/common-files.ts')

    state.query = { fileName: target }
    state.status = 200
    await expect(downloadCommonFile({})).resolves.toEqual({ code: 403, msg: '禁止直接访问私有资源' })
    expect(state.status).toBe(403)

    state.query = { resource: target }
    state.status = 200
    await expect(downloadResource({})).resolves.toEqual({ code: 403, msg: '禁止直接访问私有资源' })
    expect(state.status).toBe(403)
  })
})
