# StriveZs 的个人网站

[访问主站](https://strivezs.com/)

构建输入、公开笔记与静态资源均在 `journal/`。GitHub Actions 从 `master` 构建，只发布 `release.py` 校验过的静态文件。Cloudflare 服务单独部署。构建与发布使用 GitHub Secrets，仓库中只保存模板和公开数据。

## 本地核对

在新的工作副本中使用 Python 3.12 和 Node.js 运行以下命令。构建会更新工作副本中的页面，请勿将生成目录整体提交。

```sh
python3 -B check_source.py
python3 -B journal/build.py --reuse-published
python3 -B journal/test_refresh.py
node --test journal/cloudflare/test.mjs journal/cloudflare/admin/test.mjs journal/cloudflare/briefs/test.mjs
python3 -B journal/release.py --out _site
```

提交前请核对暂存文件并再次运行 `check_source.py`。不要推送数据库导出、调试日志、配置密钥或旧仓库的历史。线上出刊会另外恢复已发布简报、刷新资讯并核对历史目录。
