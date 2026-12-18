# @local/dsh-zhihu-cli

> Version: 0.1.0 · DSH bundle plugin

知乎开放平台（Zhihu Open Platform）原生工具集：把 [zhihu-cli](https://github.com/dawnswwwww/zhihu-cli)（知乎开放平台命令行，v0.3.0）包装为 DSH 原生工具。模型直接调用 `zhihu_*` 工具，插件在内部 spawn CLI 子进程，把结果以 JSON 文本返回——无 MCP 中间层、无 shell 往返。

## 功能说明

| 工具 | 说明 | CLI 命令 |
|---|---|---|
| `zhihu_search` | 搜索知乎站内内容（问题、回答、文章），返回标题、摘要、作者与链接 | `search zhihu` |
| `zhihu_global_search` | 检索全网内容（不含 zhihu.com 站内），支持 `host==` 等过滤表达式 | `search global` |
| `zhihu_hot_list` | 获取知乎当前热榜条目 | `hot` |
| `zhihu_ask` | 向知乎「直答」AI 提问（fast / thinking / agent 三种模型），返回回答全文 | `ask` |
| `zhihu_kb_list` | 列出你创建或订阅的知乎知识库 | `kb list` |
| `zhihu_kb_items` | 分页查看某知识库的文档列表（含自动摘要） | `kb items` |
| `zhihu_kb_upload` | 上传文档到知识库（pdf/md/txt/ppt(x)/xls(x)/doc(x)/图片/mobi/epub/csv/azw3，≤100MB） | `kb upload` |
| `zhihu_kb_search` | 知识库 RAG 检索（关键词检索，返回文档级结果） | `kb search` |
| `zhihu_quota` | 查询 API 额度（knowledge / tools / zhida_openai 等池） | `quota` |

### 鉴权机制

访问密钥**不写进任何配置文件**：每次工具调用时从 DSH 凭据库解析 `ZHIHU_API_KEY`（`~/.dsh/.credentials.yaml` 的 refs 段），以环境变量 `ZHIHU_ACCESS_SECRET` 注入 CLI 子进程。轮换密钥后下一次调用即生效，无需重启或改配置。

### 配置项

插件条目（`cordis.patch.yml`）支持以下配置，均有默认值：

| 配置项 | 默认 | 说明 |
|---|---|---|
| `cliPath` | `''` | CLI 二进制位置；留空使用 `~/.dsh/bin/zhihu-cli/zhihu.exe` |
| `defaultKbId` | `''` | 上传/检索省略库 ID 时的默认知识库 |
| `askModel` | `thinking` | `zhihu_ask` 默认模型（fast/thinking/agent） |
| `timeoutMs` | 60000 | 一般工具调用超时 |
| `uploadTimeoutMs` | 300000 | 大文件上传超时 |

## 使用方法

### 1. 安装 CLI 二进制（一次性）

CLI 是独立二进制，需要先放置到固定目录：

```bash
# 从 npm registry 下载 win32-x64 平台包并解压
npm pack @dawnswwwww/zhihu-cli-win32-x64   # 或直接下载 tgz
tar -xzf zhihu-cli-win32-x64-0.3.0.tgz
mkdir -p ~/.dsh/bin/zhihu-cli
cp package/bin/zhihu.exe ~/.dsh/bin/zhihu-cli/
```

### 2. 初始化知识库（一次性，需人工操作）

首次使用知识库需在 https://zhida.zhihu.com/repositories/square 网页上初始化。

### 3. 配置密钥

在 `~/.dsh/.credentials.yaml` 的 `refs` 段添加：

```yaml
refs:
  ZHIHU_API_KEY: <你的知乎开放平台 Access Secret>
```

### 4. 安装插件

```bash
# 在 DSH 会话中调用 plugin_manager：
#   install_bundle · target: <插件源码目录>
```

插件源码为完全自包含（零依赖），本地目录安装即可，HMR 激活无需重启。

### 5. 验证

依次调用 `zhihu_hot_list`、`zhihu_kb_list`、`zhihu_quota` 确认连接正常；上传一个文档后等待约 30 秒再调用 `zhihu_kb_search` 验证 RAG 链路。

## 已知限制

- **RAG 索引延迟**：文档上传后约 30 秒向量索引构建完成，期间 `zhihu_kb_search` 返回空结果属正常。
- **知识库 ID 精度**：19 位数字 ID 必须作为字符串传入，不要作为数字。
- **超时保护**：工具调用有子进程层（`timeoutMs`）与执行器层双层超时，CLI 卡死不会无限挂起。
- **流式输出**：`zhihu_ask` 当前为非流式模式返回完整回答。

## 目录结构

```
zhihu-cli-plugin/
├── package.json          # dsh.bundle.patch 清单（v0.1.0）
├── cordis.patch.yml     # 插件条目（insert 一行）
├── index.js             # apply(ctx, config)：注册工具
├── lib/
│   ├── run.js           # spawn 封装：env 注入密钥、超时、JSON 解析
│   └── tools.js         # 9 个工具的 schema 与 handler
├── locale/              # en.json / zh.json（标题、描述、详情页）
├── docs/DETAIL.md       # 插件详情页文档
└── icon.svg
```
