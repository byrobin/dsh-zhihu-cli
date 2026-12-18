// dsh-zhihu-cli：把 zhihu-cli（知乎开放平台 CLI）包装为 DSH 原生工具
// 完全自包含：不 import profile 依赖，避免源码在 profile 外时解析失败。
// 密钥每次调用时从 DSH 凭据库（~/.dsh/.credentials.yaml 的 ZHIHU_API_KEY）实时解析。
import { buildTools } from './lib/tools.js'

export const inject = ['tools', 'credentials']

/** 配置默认值（无需 schemastery，apply 内归一化） */
function resolveConfig(config) {
  const c = config ?? {}
  return {
    cliPath: typeof c.cliPath === 'string' && c.cliPath.trim() ? c.cliPath.trim() : '',
    defaultKbId: typeof c.defaultKbId === 'string' ? c.defaultKbId : '',
    askModel: ['fast', 'thinking', 'agent'].includes(c.askModel) ? c.askModel : 'thinking',
    timeoutMs: Number(c.timeoutMs) > 0 ? Number(c.timeoutMs) : 60000,
    uploadTimeoutMs: Number(c.uploadTimeoutMs) > 0 ? Number(c.uploadTimeoutMs) : 300000,
  }
}

export function apply(ctx, config) {
  const CREDENTIAL_REF = 'ZHIHU_API_KEY'
  const resolved = resolveConfig(config)

  /** 解析凭据；每次调用都重新读，轮换后立即生效 */
  const resolveSecret = async () => ctx.credentials.resolve(CREDENTIAL_REF)

  for (const tool of buildTools(resolved, resolveSecret)) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-zhihu-cli: ${tool.name}`)
  }
}
