// zhihu-cli 子进程封装：env 注入密钥、超时、JSON 解析、错误透传
import { spawn } from 'node:child_process'

/**
 * 运行 zhihu CLI 的一条命令，返回解析后的 stdout JSON。
 * 密钥每次调用时从凭据库解析，以最小 env 注入子进程。
 * @param {string} cliPath CLI 二进制路径
 * @param {string[]} args 命令参数
 * @param {string} secret 本次调用的访问密钥
 * @param {number} timeoutMs 超时毫秒
 * @param {AbortSignal} signal 取消信号
 * @returns {Promise<unknown>} 解析后的 JSON
 */
export async function runZhihu(cliPath, args, secret, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath, args, {
      env: {
        SYSTEMROOT: process.env.SYSTEMROOT ?? 'C:\\Windows',
        TEMP: process.env.TEMP ?? '',
        TMP: process.env.TMP ?? '',
        PATH: process.env.PATH ?? '',
        ZHIHU_ACCESS_SECRET: secret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''
    let settled = false
    let timer = null

    const fail = (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill()
      reject(error)
    }

    timer = setTimeout(() => {
      fail(new Error(`zhihu CLI 调用超时（${timeoutMs}ms）：${args.join(' ')}`))
    }, timeoutMs)

    const onAbort = () => fail(new Error('zhihu CLI 调用已取消'))
    if (signal) {
      if (signal.aborted) return fail(new Error('zhihu CLI 调用已取消'))
      signal.addEventListener('abort', onAbort, { once: true })
    }

    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    child.on('error', (err) => fail(err))
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)

      const trimmed = stdout.trim()
      if (code !== 0) {
        const detail = stderr.trim() || trimmed || `exit code ${code}`
        fail(new Error(`zhihu CLI 失败：${detail}`))
        return
      }
      if (trimmed.length === 0) {
        reject(new Error('zhihu CLI 返回空输出'))
        return
      }
      try {
        resolve(JSON.parse(trimmed))
      } catch {
        // CLI 某些命令输出非 JSON（如帮助文本），原样透传
        resolve(trimmed)
      }
    })
  })
}
