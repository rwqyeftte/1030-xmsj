# 文献研究中心 · GitHub Pages 发布说明

Pages 托管检索、精读、笔记和研究画布的静态前端。公开站的模型请求由 Sites 接口处理，也可用本仓库的 Node.js 服务自托管。[打开网站](https://litera-center.github.io/) · [源码仓库](https://github.com/rwqyeftte/1030-xmsj)

## 本地运行与发布前检查

使用 Node.js 22，在仓库根目录运行 `npm ci` 安装依赖，`npm run dev` 启动开发服务器。`npm test` 运行单元测试，`npm run build:pages` 完成类型检查并将前端写入 `dist-pages/`。构建后可用 `npm run test:browser` 启动临时静态服务器和隔离的本机 Chrome 会话，检查页面与研究流程。

2026 年 11 月 13 日的精读与画布交互可按下面的步骤复核。

1. 打开《老字号包装的叙事性设计研究》的文本精读，用「本篇结构」跳到「2.1 叙事主题」。目录保留收录章节的原编号。[文章精读](https://litera-center.github.io/#/resources/A02/read?view=text)
2. 选中一段文字，记下观察或直接点「放到项目画布」。独立阅读时可选择或创建项目，从项目内阅读时沿用当前项目。PDF 段落、图片区域、视频时间点与片段也支持放入画布。
3. 点「查看画布卡片」并单击卡片，查看原始来源与个人观察。「回到原文」可定位阅读位置，「返回原工作版位置」可找到原来的卡片。桌面详情显示在右栏，手机上从底部打开。

## 发布静态前端

两个站点均在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**，共用一份源码和一套馆藏。

1. 将改动推送到 `rwqyeftte/1030-xmsj` 的 `main` 分支。[原站工作流](https://github.com/rwqyeftte/1030-xmsj/actions/workflows/deploy-pages.yml) 自动测试、构建并发布到[原网址](https://rwqyeftte.github.io/1030-xmsj/)。
2. 进入 [LITERA 发布工作流](https://github.com/litera-center/litera-center.github.io/actions/workflows/deploy-pages.yml)，选择 **Run workflow → main → Run workflow**。该流程读取源码仓库的 `main`，在构建日志中记录实际提交，重新测试后从根目录发布。两次发布之间如有新的源码提交，请核对提交号。
3. 确认部署成功，打开[检索页](https://litera-center.github.io/#/search)并尝试刷新、打开 PDF 和使用 AI 辅助检索。更换域名后，本机项目和笔记仍保存在原网址下。

本地运行 `GITHUB_REPOSITORY=litera-center/litera-center.github.io npm run build:pages` 可复现正式站根目录路径。未指定仓库时默认构建原站的 `/1030-xmsj/` 路径。本地开发使用 `/search`。

单独交付源码包时运行 `npm run package:pages`。输出目录 `release/1030-xmsj-时间戳/` 内的 `PUBLISH_MANIFEST.json` 记录本次打包文件的大小和 SHA-256。脚本排除开发缓存、浏览器数据、测试截图和本机环境变量文件。

## 自托管 Node.js AI 服务

论文相关性判断需要前后端同时更新。发布 Pages 只替换前端，已有 Sites 接口也需要实现同一套审读逻辑，或将接口地址指向新版 Node 服务。旧接口只返回关键词时，网页会标明尚未判断论文相关性。部署 Node 服务时保留 `scripts/paper-review.mjs` 及同版本 `contracts/` 下的论文目录、逐页索引、课程论文与文字节选。请为连续模型请求预留足够的代理响应时间。

如需公开版使用 DeepSeek 辅助检索、专题与阅读问答或 PDF 选段解读，需要同时配置后端和前端构建。

1. 在支持 Node.js 22 和 HTTPS 的后端部署这份源码，安装依赖，在后端的 Secret 中设置 `DEEPSEEK_API_KEY`，并设置 `READER_SITE_ORIGIN=https://litera-center.github.io`。
2. 使用 `npm run start:reader-api` 启动服务，监听托管平台提供的 `PORT`。公开 Node 服务每个进程最多同时处理 10 个 AI 请求，所有访客共用。并发已满时返回 HTTP 429，已有请求结束后即可重试。服务不设每小时请求次数上限。
3. 在发布工作流中或它读取的 Actions 变量中，将 `VITE_READER_API_URL` 设为后端完整的 HTTPS 地址，以 `/api/reader` 结尾。重新运行 Pages 工作流，使公开接口地址进入前端构建。密钥保存在后端。
4. 打开已部署的站点，提交一次辅助检索或阅读问题来验证模型响应。静态发布成功仅能确认前端已部署。前端缺少接口地址时，会提示服务尚未配置。

本地开发可通过服务端环境变量或被 Git 忽略的 `.env.local` 提供密钥。服务端支持 Windows 系统代理和 `DEEPSEEK_HTTPS_PROXY`。运行 `node tests/reader-ai.mjs` 可检查检索流程，附加 `--live` 会调用真实模型。

## 资料范围与保存位置

- 本次收录的 121 份文献含 116 份 PDF 与 5 份 CAJ。每份 CAJ 另附可在线阅读的 PDF。22 张图片保留原图及浏览用缩略图。文件存于 `catalog-assets/`。其中两份大 PDF 在仓库内分段保存，构建时按原顺序还原，访客可从各自的单一 PDF 地址阅读或下载。Pages 构建时校验文件与目录中的 SHA-256，再将它们和逐页全文索引发布到站点的 `catalog/` 路径。
- 课程节选包括论文 A01–A04、书籍 B01–B04 的 8 个实际 PDF 文件，以及 V01–V03 的 3 段视频预览。各条编目注明课程包未附公开再分发许可。I01–I18 的 18 张课程图片预览标为原作权利信息未载明。
- 保温瓶专题包含 3 张附来源和权利标注的图像，分别标注为 CC0、作者释入公有领域、文件页标注美国公有领域。专题另有原创导读。每件图像的详情页可以核对其来源。
- 合成种子资料、示例笔记和项目用于展示研究流程。`PRIVATE-DEMO` 标记的是合成记录。访问者自行上传的文件、项目和笔记保存在自己的浏览器中，问答记录保存在当前标签页的会话中。
