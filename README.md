# Atelier：一个 Atoms 式的 AI 应用生成器

![作品集：六个由团队一次生成的示例网站](docs/screenshots/gallery.png)

用一句话描述想要的网站或应用，四个智能体接力完成：**Nova** 定方向与结构，**Mila** 为作品拍摄专属图片，**Rex** 写代码（实时流式可见），**Quinn** 在浏览器里真正把作品跑起来查错，出错时自动交回 Rex 修复。产出的是带真实图片、能交互、数据云端保存的作品，可以一键分享。

**在线体验：https://atelier.chengmarc.com**，无需注册。首页的 6 个示例作品是团队预先生成的，点开立即可用，不消耗生成额度；自己输入需求，大约 60–90 秒得到第一个版本。

实现思路、关键取舍、完成程度与后续计划见 [说明文档](docs/WRITEUP.md)。

| Mila 并行拍图（约 10 秒） | 完成：预览 + Quinn 检查通过 |
|---|---|
| ![Mila 正在拍图](docs/screenshots/painting.png) | ![完成的作品](docs/screenshots/workspace.png) |

## 功能

**主流程**
- 首页输入需求，或从作品集里 Remix 一个示例，进入工作台
- 左侧对话：Nova 先给出 3–6 条计划；判断这句话是否需要改代码，只是提问时直接回答，不浪费一次生成
- 右侧：预览（桌面 / 平板 / 手机宽度）、代码（生成过程中逐行流式显示，可复制或下载）、数据、版本
- 继续对话修改，每次修改产生一个新版本

**延展能力**
1. **AI 配图**：Nova 在计划里为每个作品写 3–4 条图片需求，Mila 用 Cloudflare Workers AI（Flux）并行生成，约 10 秒，再交给 Rex 写进页面
2. **运行时 QA + 自动修复**：每个新版本加载后，Quinn 收集未捕获异常和 Promise 拒绝；有错误就把错误信息交给 Rex 修一次（可关闭），修不好再由用户手动触发
3. **生成的应用自带云端持久化**：生成的应用照常写 `localStorage`，数据会透明地同步到 D1。刷新、换设备、打开分享链接都能看到同一份数据；工作台的「数据」页可以查看和清空
4. **版本历史与回滚**：任意版本可预览，可一键回滚（回滚本身也生成一个新版本，历史不丢）
5. **分享与 Remix**：`/p/<id>` 是全屏可用的独立应用页；访客可一键 Remix 到自己的工作台继续改

## 实现思路与关键取舍

```
浏览器 (原生 JS SPA)                Cloudflare Worker                      模型
 ├─ 对话 / 预览 / 代码 / 数据 / 版本  ├─ /api/projects/:id/chat  ── SSE ──►  Nova  Gemini 3.5-flash-lite
 │       ▲  SSE 事件流                │   规划 → 绘图 → 编码 → 保存版本        Mila  Workers AI Flux-2
 │                                    │   /img/:id  图片（D1）                 Rex   Gemini 3.5-flash
 ├─ iframe ← /raw/:id/:n ─────────────┤  /raw  注入 bridge，CSP sandbox
 │   bridge: localStorage ⇄ /api/kv ──┤  /api/kv  应用数据（CORS）
 └─ Quinn: 收集 iframe 的运行错误 ────┘  D1: projects / messages / versions / kv
```

| 取舍 | 选择 | 理由 |
|---|---|---|
| 生成物形态 | 单个自包含 `index.html` | 6–8 小时内最能保证「生成即可运行」：无需构建、无依赖安装，预览就是一个 iframe。代价是不能生成多文件 / 有后端的应用 |
| 示例怎么选 | 品牌官网和落地页，而不是工具类小应用 | 这类作品以版式、排版和图片为主，再加一两个交互，Flash 模型一次就能做好，而且看起来像真产品；番茄钟一类工具网上有成千上万个，展示不出差异 |
| 配图 | Workers AI 的 Flux，而不是 Gemini | 测试时 Gemini 图像模型的免费额度为 0；Workers AI 每天有免费额度，并且和 Worker 在同一个平台上 |
| 示例作品 | 预先生成一次，访客点击即 Remix | 首屏就能看到效果，不必等待，也不消耗免费额度；Remix 会带上原对话，能看到团队是怎么做出来的 |
| 修改方式 | 每次返回完整文件，而不是 diff | 模型输出 diff 的失败率明显更高；完整文件让每个版本都可以独立回滚 |
| 隔离 | 应用以 CSP `sandbox`（不含 `allow-same-origin`）提供 | 生成的代码运行在不透明源里，读不到 Atelier 的存储，也无法以用户身份调用 API |
| 持久化 | 注入一个 `localStorage` 替身，首屏数据随 HTML 一起下发，写入时批量回传 | 沙箱里原生 `localStorage` 会直接报错；替身让模型最自然的写法直接获得云端持久化，不需要它学一套新 SDK |
| QA 放在哪 | 浏览器端 | 应用只在浏览器里真正运行；服务端做静态检查抓不到运行时错误 |
| 模型 | 规划用 flash-lite，编码用 flash；每个角色有一条降级链 | 免费额度按模型限流，遇到 429/503 时在开始输出前自动换下一个模型 |
| 后端 | 单个 Worker + D1，无框架、无前端构建 | 复杂度集中在 agent 流程上；部署只需一条 `wrangler deploy` |
| 区域 | Worker 固定在 `gcp:us-central1` 执行 | 国内访客会被路由到香港节点，而 Gemini 拒绝来自香港的请求 |
| 账号 | 无注册：浏览器生成匿名 owner id | 题目要求无需注册；owner id 是能力凭证而非身份 |

## 完成程度

**已完成**：上面列出的主流程和 5 项延展能力；全部部署在线；端到端用无头浏览器跑通（生成 → 交互 → 数据同步 → 修改 → 刷新恢复 → 分享页 → 故意出错与自动修复）；`npm test` 覆盖规划协议解析、HTML 提取、bridge 注入和转义。

**没做 / 已知限制**
- 生成的应用不能调用外部 API 或加载 CDN（在沙箱里离线运行，提示词里也禁止了）
- 同一个应用的数据所有访客共享（分享链接看到的就是你的数据），没有按访客隔离
- 免费 Gemini 额度有限：主模型被限流时先等待重试一次，仍不行就降级到 flash-lite，此时页面质量会明显下降；额度彻底用完时会有明确提示
- 图片存在 D1 里（每张 100–300 KB），够演示用；正式产品应改用 R2 + 图片缩放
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
| `src/agents.js` | Nova、Rex 的提示词、规划协议解析、HTML 提取 |
| `src/artist.js` | Mila：图片需求解析、Flux 生成与存储 |
| `scripts/make-showcase.mjs` | 通过真实流程生成首页示例并截图 |
| `scripts/make-globe.mjs` | 从 Natural Earth（world-atlas）采样陆地点，生成 `public/globe-dots.js` |
| `public/home.js`、`globe.js` | 首页的故事地球、评价、定价、常见问题；故事与评价是标注过的示例数据 |
| `src/gemini.js` | Gemini 流式调用与模型降级 |
| `src/bridge.js` | 注入生成应用的运行时（localStorage 同步、错误上报） |
| `public/` | 前端，无构建步骤；`mascots.js` 是四个角色的 SVG 形象 |
| `migrations/` | D1 表结构 |

## 许可

MIT
