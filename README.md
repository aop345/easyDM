# easyDM

easyDM 是一款面向个人开发者的本地优先桌面数据库物理建模工具，通过可视化 ER 图设计数据库结构，并支持 SQL 正向生成与数据库逆向导入。

<div align="center">
  <img src="./src/assets/images/usage.gif" style="width:600px;height:auto;">
</div>

## 快速下载

- [macOS 下载（DMG 安装包）](https://gitee.com/immediately_rich/easy-dm-dev/releases)
- [Windows 下载（NSIS 安装包）](https://gitee.com/immediately_rich/easy-dm-dev/releases)

## 功能特点

- 可视化 ER 图建模：新建表、字段、主键、外键、索引与唯一约束，支持拖拽、框选、自动布局与撤销重做。
- 多数据库方言：支持 MySQL、MySQL 5.7、SQL Server、Oracle、PostgreSQL 与 SQLite 的 DDL 生成。
- 双向工程：模型生成 SQL 预览与导出；连接真实数据库逆向导入表结构；支持 SQL 文件导入。
- 项目文件：`.pdmx` 本地文件保存模型与画布布局，支持多 ER 图与版本迁移。
- 导出能力：SQL 导出、ER 图 JPG 导出、多图 ZIP 打包。
- AI 辅助：自然语言生成或修改模型，所有变更经本地校验与人工确认后应用。
- 本地优先：无需账号，核心建模功能可离线使用；密码与 API Key 不明文落盘。
- 中英文界面、浅色/深色主题、快捷键与操作日志。

详细操作见[操作手册](docs/操作手册.md)，开发与配置说明见[开发手册](docs/开发手册.md)。

## 技术栈

Electron 33 · Vue 3 · TypeScript 5 · Vite 6 · Pinia 2 · Element Plus · Vue Flow · dagre · Vitest 5 · electron-builder 25

## 打赏

如果 easyDM 对你有帮助，可以随意打赏一杯咖啡，支持我持续更新。打赏自愿，不强制。

<div align="center">
  <img src="./src/assets/images/qrcode.png" style="width:600px;height:auto;">
</div>
