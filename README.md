# Atelier：一个 Atoms 式的 AI 应用生成器

![运行检查发现错误，自动交给工程师修复，v3 通过](docs/screenshots/autofix.png)

用一句话描述应用，三个智能体接力完成：**Nova** 拆需求、**Rex** 写代码（实时流式可见）、**Quinn** 在浏览器里真正把应用跑起来查错。出错时自动交回 Rex 修复。生成的应用立即可用，数据自动存到云端，一键分享给任何人。

**在线体验：https://atelier.chengmarc.com**，无需注册。点一个示例，大约 30–60 秒得到第一个可用版本。

上图是真实运行记录：故意要求 v2 调用一个不存在的函数，Quinn 捕获到 `TypeError`，Rex 修复后 v3 运行无报错，整个过程不需要人介入。

| 写代码时实时可见 | 分享链接（手机） |
|---|---|
| ![Rex 流式写代码](docs/screenshots/coding.png) | ![分享页](docs/screenshots/share-mobile.png) |

## 功能

**主流程**
- 首页输入需求或选一个示例，进入工作台
- 左侧对话：Nova 先给出 3–6 条计划；判断这句话是否需要改代码，只是提问时直接回答，不浪费一次生成
- 右侧：预览（桌面 / 平板 / 手机宽度）、代码（生成过程中逐行流式显示）、数据、版本
- 继续对话修改，每次修改产生一个新版本

**延展能力**
1. **运行时 QA + 自动修复**：每个新版本加载后，Quinn 收集未捕获异常和 Promise 拒绝；有错误就把错误信息交给 Rex 修一次（可关闭），修不好再由用户手动触发
2. **生成的应用自带云端持久化**：生成的应用照常写 `localStorage`，数据会透明地同步到 D1。刷新、换设备、打开分享链接都能看到同一份数据；工作台的「数据」页可以查看和清空
3. **版本历史与回滚**：任意版本可预览，可一键回滚（回滚本身也生成一个新版本，历史不丢）
4. **分享与 Remix**：`/p/<id>` 是全屏可用的独立应用页；访客可一键 Remix 到自己的工作台继续改

## 实现思路与关键取舍

```
浏览器 (原生 JS SPA)                Cloudflare Worker                      Gemini
 ├─ 对话 / 预览 / 代码 / 数据 / 版本  ├─ /api/projects/:id/chat  ── SSE ──►  Nova  (3.5-flash-lite)
 │       ▲  SSE 事件流                │     planner → engineer → 保存版本      Rex   (3.5-flash)
 ├─ iframe ← /raw/:id/:n ─────────────┤  /raw  注入 bridge，CSP sandbox
 │   bridge: localStorage ⇄ /api/kv ──┤  /api/kv  应用数据（CORS）
 └─ Quinn: 收集 iframe 的运行错误 ────┘  D1: projects / messages / versions / kv
```

| 取舍 | 选择 | 理由 |
|---|---|---|
| 生成物形态 | 单个自包含 `index.html` | 6–8 小时内最能保证「生成即可运行」：无需构建、无依赖安装，预览就是一个 iframe。代价是不能生成多文件 / 有后端的应用 |
| 修改方式 | 每次返回完整文件，而不是 diff | 模型输出 diff 的失败率明显更高；完整文件让每个版本都可以独立回滚 |
| 隔离 | 应用以 CSP `sandbox`（不含 `allow-same-origin`）提供 | 生成的代码运行在不透明源里，读不到 Atelier 的存储，也无法以用户身份调用 API |
| 持久化 | 注入一个 `localStorage` 替身，首屏数据随 HTML 一起下发，写入时批量回传 | 沙箱里原生 `localStorage` 会直接报错；替身让模型最自然的写法直接获得云端持久化，不需要它学一套新 SDK |
| QA 放在哪 | 浏览器端 | 应用只在浏览器里真正运行；服务端做静态检查抓不到运行时错误 |
| 模型 | 规划用 flash-lite，编码用 flash；每个角色有一条降级链 | 免费额度按模型限流，遇到 429/503 时在开始输出前自动换下一个模型 |
| 后端 | 单个 Worker + D1，无框架、无前端构建 | 复杂度集中在 agent 流程上；部署只需一条 `wrangler deploy` |
| 区域 | Worker 固定在 `gcp:us-central1` 执行 | 国内访客会被路由到香港节点，而 Gemini 拒绝来自香港的请求 |
| 账号 | 无注册：浏览器生成匿名 owner id | 题目要求无需注册；owner id 是能力凭证而非身份 |

## 完成程度

**已完成**：上面列出的主流程和 4 项延展能力；全部部署在线；端到端用无头浏览器跑通（生成 → 交互 → 数据同步 → 修改 → 刷新恢复 → 分享页 → 故意出错与自动修复）；`npm test` 覆盖规划协议解析、HTML 提取、bridge 注入和转义。

**没做 / 已知限制**
- 生成的应用不能调用外部 API 或加载 CDN（在沙箱里离线运行，提示词里也禁止了）
- 同一个应用的数据所有访客共享（分享链接看到的就是你的数据），没有按访客隔离
- 免费 Gemini 额度有限，高峰期可能遇到 429，会有明确提示
- 连接中断时，服务端仍会把这一轮跑完并保存版本（刷新可见），但不能续接正在显示的流
- 没有登录，换浏览器就看不到自己的项目列表（应用本身和数据仍可通过链接访问）

## 如果继续投入，优先级

1. **元素级修改**：在预览里点选元素，把它的选择器和样式带进对话（「把这个按钮改成…」）。修改是最高频的操作，这是体验提升最大的一项
2. **多文件项目 + diff 编辑**：应用变大后整文件重写又慢又贵，改成按文件、按片段编辑
3. **真正的后端能力**：给生成的应用一个按集合组织的数据 API（类似 Atoms 接 Supabase），并支持按访客隔离数据
4. **更强的 QA**：除运行错误外，让 Quinn 按计划逐条模拟点击验证，并做截图比对
5. **账号与额度**：可选登录以跨设备同步项目列表；按用户限流

## 本地开发

需要 Node 20+ 和一个 Cloudflare 账号。

```sh
npm install
echo "GEMINI_API_KEY=<你的 key>" > .dev.vars
npx wrangler d1 migrations apply atelier --local
npm run dev        # http://localhost:8787
npm test
```

部署：先 `npx wrangler d1 create atelier`，把 id 填进 `wrangler.jsonc`，然后依次运行 `npm run db:init`、`npx wrangler secret put GEMINI_API_KEY`、`npm run deploy`。

| 路径 | 内容 |
|---|---|
| `src/worker.js` | 路由、D1 读写、一轮对话的 SSE 流程、分享页 |
| `src/agents.js` | 三个角色的提示词、规划协议解析、HTML 提取 |
| `src/gemini.js` | Gemini 流式调用与模型降级 |
| `src/bridge.js` | 注入生成应用的运行时（localStorage 同步、错误上报） |
| `public/` | 前端，无构建步骤 |
| `migrations/` | D1 表结构 |

## 许可

MIT
