// zhihu 工具定义：每个工具的 schema 与 handler
import { runZhihu } from './run.js'

/** CLI 默认安装位置（config.cliPath 为空时使用） */
const DEFAULT_CLI_PATH = 'C:\\Users\\ByRob\\.dsh\\bin\\zhihu-cli\\zhihu.exe'

/**
 * 构建全部 zhihu 工具定义。
 * @param {object} config 插件配置
 * @param {function} resolveSecret 凭据解析函数（来自 index.js，绑定 ctx.credentials）
 * @returns {Array} 工具定义数组
 */
export function buildTools(config, resolveSecret) {
  const cliPath = (config.cliPath && String(config.cliPath).trim()) || DEFAULT_CLI_PATH
  const defaultKbId = config.defaultKbId ? String(config.defaultKbId) : ''
  const askModel = ['fast', 'thinking', 'agent'].includes(config.askModel) ? config.askModel : 'thinking'
  const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 60000
  const uploadTimeoutMs = Number(config.uploadTimeoutMs) > 0 ? Number(config.uploadTimeoutMs) : 300000

  /** 解析密钥；缺失时抛出可操作的错误 */
  const secret = async () => {
    const hit = await resolveSecret()
    if (!hit || typeof hit.value !== 'string' || hit.value.length === 0) {
      throw new Error('ZHIHU_API_KEY 未配置：请在 ~/.dsh/.credentials.yaml 的 refs 段添加该凭据后重试')
    }
    return hit.value
  }

  /** 运行 CLI（一般超时） */
  const run = async (args, signal) => runZhihu(cliPath, args, await secret(), timeoutMs, signal)
  /** 运行 CLI（上传专用超时） */
  const runUpload = async (args, signal) => runZhihu(cliPath, args, await secret(), uploadTimeoutMs, signal)

  /** 知识库 ID 参数说明 */
  const kbIdParam = {
    type: 'string',
    description: defaultKbId ? `知识库 ID；留空使用默认库 ${defaultKbId}` : '知识库 ID；留空使用你的默认知识库（可在 zhida.zhihu.com/repositories/square 查看）',
  }

  /** 字符串或字符串数组归一化为数组 */
  const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v])

  return [
    {
      name: 'zhihu_search',
      description: '搜索知乎站内内容（问题、回答、文章）。返回标题、摘要、作者与链接。',
      parameters: {
        query: { type: 'string', required: true, description: '搜索关键词' },
        count: { type: 'number', description: '结果数，默认 10，最大 10' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const out = await run(['search', 'zhihu', args.query, '--count', String(args.count ?? 10)], exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_global_search',
      description: '通过知乎检索全网内容（不含 zhihu.com 站内内容，那部分用 zhihu_search）。支持高级过滤表达式。',
      parameters: {
        query: { type: 'string', required: true, description: '搜索关键词' },
        count: { type: 'number', description: '结果数，默认 10，最大 20' },
        filter: { type: 'string', description: '过滤表达式，如 host=="example.com" AND publish_time>=1778494631' },
        db: { type: 'string', description: '索引库：all（默认）/realtime/static' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['search', 'global', args.query, '--count', String(args.count ?? 10)]
        if (args.filter) argv.push('--filter', args.filter)
        if (args.db) argv.push('--db', args.db)
        const out = await run(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_hot_list',
      description: '获取知乎当前热榜条目。',
      parameters: {
        limit: { type: 'number', description: '条目数，默认 30，最大 30' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const out = await run(['hot', '--limit', String(args.limit ?? 30)], exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_ask',
      description: '向知乎「直答」AI 提问（chat/completion 模型）。返回模型回答全文。',
      parameters: {
        query: { type: 'string', required: true, description: '用户问题' },
        model: { type: 'string', description: `模型：fast / thinking（默认 ${askModel}）/ agent` },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const out = await run(['ask', args.query, '--model', args.model || askModel], exec.signal)
        const content = out?.choices?.[0]?.message?.content
        if (typeof content !== 'string') return JSON.stringify(out)
        return content
      },
    },
    {
      name: 'zhihu_kb_list',
      description: '列出你创建或订阅的知乎知识库。',
      parameters: {
        scope: { type: 'string', description: '范围：all（默认）/created/subscribed' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['kb', 'list']
        if (args.scope && args.scope !== 'all') argv.push('--scope', args.scope)
        const out = await run(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_kb_items',
      description: '分页查看某知识库的文档列表（含自动摘要）。',
      parameters: {
        kb_id: { type: 'string', required: true, description: '知识库 ID（19 位数字字符串，注意不要作为数字传入）' },
        cursor: { type: 'string', description: '上一页响应中的 NextCursor 游标' },
        limit: { type: 'number', description: '每页数量，默认 20，最大 20' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['kb', 'items', String(args.kb_id), '--limit', String(args.limit ?? 20)]
        if (args.cursor) argv.push('--cursor', args.cursor)
        const out = await run(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_kb_upload',
      description: '上传文档到知乎知识库（pdf/md/txt/ppt(x)/xls(x)/doc(x)/图片/mobi/epub/csv/azw3，≤100MB）。上传后约 30 秒向量索引构建完成，期间 zhihu_kb_search 检索为空属正常。',
      parameters: {
        file_path: { type: 'string', required: true, description: '本地文件路径' },
        kb_id: kbIdParam,
      },
      timeoutMs: uploadTimeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['kb', 'upload', args.file_path]
        if (args.kb_id) argv.push('--kb-id', String(args.kb_id))
        const out = await runUpload(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_kb_search',
      description: '对知乎知识库做 RAG 检索（关键词检索，返回文档级结果）。注意：刚上传的文档需等约 30 秒索引构建后才能命中。',
      parameters: {
        query: { type: 'string', required: true, description: '检索问题' },
        kb_id: { type: 'array', description: '知识库 ID 列表（字符串数组，可多个，与 scope 二选一或并用）' },
        scope: { type: 'string', description: '范围：personal / subscription / public（可传字符串或数组）' },
        limit: { type: 'number', description: '结果数，默认 10，最大 10（按文档计）' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['kb', 'search', args.query]
        for (const id of asArray(args.kb_id)) argv.push('--kb-id', String(id))
        for (const s of asArray(args.scope)) argv.push('--scope', s)
        argv.push('--limit', String(args.limit ?? 10))
        const out = await run(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
    {
      name: 'zhihu_quota',
      description: '查询知乎开放平台 API 额度（知识库走 knowledge 池，PDF/PPT 走 tools 池，直答走 zhida_openai 池）。',
      parameters: {
        ids: { type: 'string', description: '逗号分隔的 API ID 过滤，如 knowledge,tools' },
      },
      timeoutMs,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        const argv = ['quota']
        if (args.ids) argv.push('--ids', args.ids)
        const out = await run(argv, exec.signal)
        return JSON.stringify(out)
      },
    },
  ]
}
