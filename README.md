# SQL ER Diagram · SQL 转 ER 图工具

纯前端工具，将 SQL DDL 转成实体关系图。输入 CREATE TABLE 定义，识别字段、主键、外键与关系，支持自动布局、拖动、主题选择和图片导出。

## 使用
直接打开 `index.html`，或运行 `python3 -m http.server 8080` 后访问 http://localhost:8080。第三方前端库由 CDN 加载，需联网。

## 代码
- `js/sqlParser.js`：DDL 解析
- `js/layout.js`：图布局
- `js/export.js`：导出
- `js/themes.js`：视觉主题
- `js/app.js`：工作区交互

使用 CodeMirror、D3、html2canvas、Font Awesome 等第三方库，遵循上游许可。
