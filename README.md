# ABS Journal Tracker

追踪 ABS 4*/4 经济与金融期刊（另加 JDE）、NBER 工作论文和 arXiv 经济学的新论文，并标出家庭金融和四条研究线的论文。

## 运行

需要 Node 18.17 或更新的版本。

```
npm install
npm start          # http://localhost:3000
npm test           # 检查数据清洗、标签、引用导出和接口
```

在 Render 上：Build command 填 `npm install`，Start command 填 `node server.js`。没有数据库，也没有必填的环境变量。
Render 免费版 15 分钟没人访问就会休眠，所以服务器每 10 分钟访问一次自己的 `/healthz`。
可选：把 `CROSSREF_MAILTO` 设成你的邮箱，Crossref 会用更快的队列回应。

## 数据怎么来

| 来源 | 接口 | 说明 |
|---|---|---|
| 23 本期刊 | Crossref，按 ISSN | 日期取 DOI 注册日，也就是论文上线那天 |
| NBER | 名单来自 Crossref，摘要和 JEL 码来自 data.nber.org | 每天读一次 NBER 的公开数据文件 |
| arXiv | arXiv API（econ.EM、econ.GN、econ.TH） | 超过 30 天的只保留带标签的 |

服务器启动后先取最近三个月（几秒），再补齐一年（约一分钟）。之后每小时更新一次最近三个月，每天重取一次全年。
某个来源失败时，网站保留已有论文、在页面上说明，十分钟后再试。

ReStat、JMCB、JLE、RFS 等期刊常在论文上线一年多以后才排进某一期。这些论文会在那一期（或定稿）出来的当天再列一次，并注明首次上线的日期。

## 文件

- `server.js`：定时更新，提供页面和接口
- `lib/sources.js`：期刊名单。加一本期刊只需加一行
- `lib/fetchers.js`：抓取
- `lib/clean.js`：整理标题、作者、摘要、日期，剔除目录页之类的非论文条目
- `lib/tags.js`：标签规则
- `public/`：页面。`core.js` 是搜索、引用导出等纯函数，`app.js` 是界面
- `test/fixtures/labelled.json`：人工判断过是否属于家庭金融的 355 篇论文，用来检查标签规则

## 调整标签

标签看标题、摘要和 JEL 码，词表在 `lib/tags.js` 开头。改完运行 `npm test`，它会列出哪些论文标错、哪些漏标。
Elsevier 和芝加哥大学出版社不向 Crossref 提供摘要，所以 JFE、JME、JDE、JCF、JFI、JPE、JLE 只能看标题。
