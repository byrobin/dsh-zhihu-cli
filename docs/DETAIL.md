# 知乎开放平台工具

把 [zhihu-cli](https://github.com/dawnswwwww/zhihu-cli)（知乎开放平台命令行）包装为 DSH 原生工具。模型直接调用 `zhihu_*` 工具，插件在内部 spawn CLI 子进程并把结果以 JSON 文本返回。

## 能力

| 工具 | 说明 |
|---|---|
| `zhihu_search` | 知乎站内搜索（问题/回答/文章） |
| `zhihu_global_search` | 全网搜索，支持 `host==` 过滤表达式 |
| `zhihu_hot_list` | 知乎热榜 |
| `zhihu_ask` | 知乎「直答」AI（fast/thinking/agent 三种模型） |
| `zhihu_kb_list` / `zhihu_kb_items` | 知识库列表与文档分页 |
| `zhihu_kb_upload` | 上传文档（pdf/md/txt/ppt(x)/xls(x)/doc(x)/图片/mobi/epub/csv/azw3，≤100MB） |
| `zhihu_kb_search` | 知识库 RAG 检索 |
| `zhihu_quota` | API 额度查询（knowledge/tools/zhida_openai 等池） |

## 鉴权

访问密钥不写进任何配置文件：每次工具调用时从 DSH 凭据库解析 `ZHIHU_API_KEY`（`~/.dsh/.credentials.yaml` 的 refs 段），以环境变量 `ZHIHU_ACCESS_SECRET` 注入 CLI 子进程。轮换密钥后下一次调用即生效。

## 已知限制

- **RAG 索引延迟**：文档上传后约 30 秒向量索引构建完成，期间 `zhihu_kb_search` 返回空结果属正常。
- **首次使用**：需在 https://zhida.zhihu.com/repositories/square 网页初始化知识库（一次性人工操作）。
- CLI 二进制默认位于 `~/.dsh/bin/zhihu-cli/zhihu.exe`，升级 CLI 时覆盖该文件即可，插件无需改动（也可在配置中用 `cliPath` 指定其他位置）。
