# dsh-zhihu-cli 插件设计方案

> 状态：设计稿，待确认后实施。不含已验证之外的行为承诺。

## 1. 目标

把 zhihu-cli（知乎开放平台 CLI，v0.3.0）的能力包装为 DSH 原生工具插件：

- 模型直接调用 `zhihu_*` 原生工具，无 shell 往返、无 MCP 中间层
- CLI 二进制放固定目录，不随会话/临时区清理丢失
- 密钥不落任何配置文件：每次调用时从 DSH 凭据库（`~/.dsh/.credentials.yaml` 的 `refs.ZHIHU_API_KEY`）实时解析注入

## 2. 现状与约束（实测结论）

| 项 | 结论 |
|---|---|
| CLI 二进制 | `D:\dsh\.temp\zhihu-cli-win32\package\bin\zhihu.exe`（3.2MB，v0.3.0，需移到固定目录） |
| 鉴权方式 | 环境变量 `ZHIHU_ACCESS_SECRET` 优先于 `~/.zhihu-cli/config.toml`；exe 自身写配置文件被系统拒绝（os error 5），故走 env |
| 凭据 | `~/.dsh/.credentials.yaml` 的 `refs` 段已有 `ZHIHU_API_KEY`，插件无需新增凭据 |
| RAG 检索 | 上传后立即检索返回空，向量索引约 30 秒构建后才命中（工具文档需注明） |
| 额度 | 知识库走 `knowledge` 池，PDF/PPT 走 `tools` 池，直答走 `zhida_openai` 池 |
| 进程环境 | 插件运行在 DSH 宿主进程内（非沙箱），spawn 子进程不受 pwsh 沙箱限制 |

## 3. 目录与安装布局

**CLI 固定目录**（一次性迁移，需提权一次）：

```
C:\Users\ByRob\.dsh\bin\zhihu-cli\
  └── zhihu.exe          # 自 .temp 迁入，package.json 一并保留供版本核对
```

**插件源码**（工作区内，构建产物不打包依赖——遵循「部署产物不夹带依赖包」约定；本插件零依赖）：

```
D:\dsh\zhihu-cli-plugin\
  ├── package.json          # dsh.bundle.patch 清单
  ├── cordis.patch.yml      # insert 一行插件条目
  ├── index.js              # apply(ctx, config)：注册工具
  ├── lib/
  │   ├── run.js           # spawn 封装：env 注入密钥、超时、JSON 解析、错误透传
  │   └── tools.js         # 各工具的 input schema 与 handler
  ├── locale/
  │   ├── en.json           # meta.title / meta.description / meta.detail
  │   └── zh.json
  ├── docs/DETAIL.md        # 详情页文档
  └── icon.svg
```

**安装**：`plugin_manager install_bundle`（本地目录安装，零依赖零构建脚本，不触发 approvedBuilds）。安装后 HMR 激活，无需重启宿主。

## 4. 插件条目（cordis.patch.yml）

```yaml
- insert:
    - id: dsh-zhihu-cli
      name: '@local/dsh-zhihu-cli'
      config:
        cliPath: ''        # 空 = 使用默认解析顺序，见下
        defaultKbId: ''    # 空 = CLI 默认知识库
        askModel: thinking
        timeoutMs: 60000
        uploadTimeoutMs: 300000
```

`cliPath` 解析顺序：config 显式值 → `~/.dsh/bin/zhihu-cli/zhihu.exe` → 报错并提示安装位置。

## 4.1 配置项清单与界面处理

| 配置项 | 类型/默认 | 作用 | 是否进设置界面 |
|---|---|---|---|
| `cliPath` | string / 空 | CLI 二进制位置，空走默认解析 | ✅ 文本框，留空即默认 |
| `defaultKbId` | string / 空 | `zhihu_kb_upload`/`zhihu_kb_search` 省略 kb_id 时的默认库 | ✅ 文本框 |
| `askModel` | enum fast/thinking/agent / thinking | `zhihu_ask` 默认模型 | ✅ 下拉选择 |
| `timeoutMs` | number / 60000 | 一般工具调用超时 | ✅ 数字框 |
| `uploadTimeoutMs` | number / 300000 | `zhihu_kb_upload` 大文件上传超时 | ✅ 数字框 |

界面处理原则：
- **零密钥字段**：密钥绝不出现在 config UI，走 DSH 凭据库（UI 里 ZHIHU_API_KEY 已有「已配置/来源/可写」展示）；凭据引用名固定 `ZHIHU_API_KEY`，不做成配置项
- 只保留实际用到的 5 项，不预留未启用项
- 普通字段编辑后 DSH 自动重启插件使 `apply` 重建状态，无需手动操作
- 其余行为参数（query/count/limit 等）全是工具入参，不进配置——保持配置面最小

## 5. 密钥导入机制（核心）

```js
// index.js
import { credentialRef } from '@deepseek-ai/dsh-credentials'

export const inject = ['tools']

export function apply(ctx, config) {
  const cliPath = resolveCliPath(config.cliPath)
  // 每次工具调用时解析，不在激活时缓存——密钥轮换立即生效
  ctx.tools.register({ name: 'zhihu_hot_list', ... })
}
```

每个 handler 内部：

```js
const ref = credentialRef('ZHIHU_API_KEY')
const hit = await ctx.credentials.resolve(ref)
if (!hit) throw new Error('ZHIHU_API_KEY 未配置：请在 ~/.dsh/.credentials.yaml 的 refs 段添加')

const child = spawn(cliPath, args, {
  env: {                       // 最小 env，不向子进程泄露无关机密
    SYSTEMROOT: process.env.SYSTEMROOT,
    TEMP: process.env.TEMP,
    PATH: process.env.PATH,
    ZHIHU_ACCESS_SECRET: hit.value,
  },
  timeout: toolCallTimeoutMs,
})
```

要点：
- 密钥只存在于调用栈，不写磁盘、不进配置、不进会话日志
- 凭据轮换（改 `.credentials.yaml`）下一次调用即生效，无需重启
- `describe()` 可用于向用户报告「已配置/来源/可写」而不暴露值

## 6. 工具清单（第一阶段）

镜像原 MCP 工具名，迁移零学习成本：

| 工具 | CLI 命令 | 关键参数 |
|---|---|---|
| `zhihu_search` | `search zhihu` | query, count(≤10) |
| `zhihu_global_search` | `search global` | query, count(≤20), filter, db |
| `zhihu_hot_list` | `hot` | limit(≤30) |
| `zhihu_ask` | `ask` | query, model(fast/thinking/agent) |
| `zhihu_kb_list` | `kb list` | scope(all/created/subscribed) |
| `zhihu_kb_items` | `kb items` | kb_id, cursor, limit |
| `zhihu_kb_upload` | `kb upload` | file_path, kb_id（默认库） |
| `zhihu_kb_search` | `kb search` | query, kb_id[], scope, limit —— RAG |
| `zhihu_quota` | `quota` | ids |

第二阶段（按需）：`zhihu_pdf_parse`、`zhihu_ppt_generate`、`zhihu_user_*`（用户内容/收藏夹）、问题发现。

统一输出契约：stdout JSON 直出（CLI 原生格式），非零退出或解析失败时把 stderr 原文作为错误抛出——与 MCP 行为一致，模型不会看到假成功。

`zhihu_kb_search` 与 `zhihu_kb_upload` 的 DESCRIPTION 中注明：上传后约 30 秒索引构建，期间检索为空属正常。

## 7. metadata 清单（安装前必查项）

- `locale/zh.json`：`meta.title`（如「知乎开放平台工具」）、`meta.description`（能力+使用+限制，只写已实现已验证的）、`meta.detail: docs/DETAIL.md`
- `locale/en.json`：同上，sentence case
- `icon.svg`：原创图标，≤256KiB，留在包内
- `package.json` `exports`：`{ "./locale/*.json": "./locale/*.json", "./icon": "./icon.svg" }`；`files` 列全 index.js / lib / cordis.patch.yml / locale / docs / icon.svg
- 安装后核对：插件行标题/描述/图标、详情文档、无 metadata 诊断

## 8. 实施步骤（确认后执行）

1. 迁移 CLI：`D:\dsh\.temp\zhihu-cli-win32` → `~/.dsh/bin/zhihu-cli/`（提权一次）
2. 写插件八件套（package.json / cordis.patch.yml / index.js / lib×2 / locale×2 / docs / icon）
3. `plugin_manager install_bundle`（本地目录）
4. 实测矩阵：`zhihu_hot_list` / `zhihu_search` / `zhihu_ask` / `zhihu_kb_list` / `zhihu_kb_upload`（复用 rag-test.md 或新文档）/ 等 30 秒 `zhihu_kb_search` 命中 / `zhihu_quota`
5. 清理 `.temp` 下的 tgz 与解压目录；确认 mcp-zhihu 保持 `disabled: true` 不动

## 9. 风险与备注

- CLI 二进制升级：重新下载 win32 包覆盖固定目录即可，插件无感（cliPath 不变）
- `ask` 用非流式模式返回完整 JSON；流式需求二期再加
- 子进程 env 最小化：只传 PATH/SYSTEMROOT/TEMP + 密钥，避免宿主环境变量整体泄露给 CLI 进程
- 宿主重启后插件自动重载，凭据解析逻辑不变，无需任何持久化状态
