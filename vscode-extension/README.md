# Antigravity Chat Manager

[English](#english) | [简体中文](#简体中文)

<table>
  <tr>
    <td align="center" valign="top">
      <img src="https://raw.githubusercontent.com/zyw637/antigravity-chat-manager/main/docs/preview-main.jpg" alt="Antigravity Chat Manager Main View" width="320" />
      <br />
      <sub>Project tabs, time grouping &amp; quick actions</sub>
    </td>
    <td align="center" valign="top">
      <img src="https://raw.githubusercontent.com/zyw637/antigravity-chat-manager/main/docs/preview-archived.png" alt="Antigravity Chat Manager Archived View" width="320" />
      <br />
      <sub>Archived conversations &amp; instant search</sub>
    </td>
  </tr>
</table>

## English

> Unofficial community extension for Google Antigravity IDE.

A lightweight, zero-dependency sidebar extension for **Google Antigravity IDE** to manage all your AI chat conversations by project and date.

### Features

- **Project Tabs**: Browse conversations under `All`, each Antigravity project (e.g., `my-app`), and `No Project` with live count badges.
- **Time Grouping & Search**: Groups conversations into Today, Yesterday, 2 Days Ago, and 3+ Days Ago, with instant filtering by title or conversation ID.
- **Batch Archive & Delete**: Multi-select (single click, group checkbox, select all, or `Shift`-range select) to archive, unarchive, or permanently delete conversations in bulk with a confirmation dialog.
- **Standalone IDE Support**: Automatically reads local `~/.gemini/antigravity/` storage when only Antigravity IDE is open, and seamlessly uses the `chat-manager` Sidecar bridge when Antigravity 2.0 is running.
- **Multi-Language UI**: Built-in support for 6 mainstream UI languages (follows IDE display language automatically by default, with one-click live switching via the globe icon in the panel header or the `antigravityChatManager.language` setting).
- **Zero External Dependencies**: Uses Node.js built-ins only (`node:sqlite` with `sqlite3` CLI fallback) with no background polling.

### Usage

1. After installation, click the **Chat Manager** icon in the left Activity Bar to open the conversation list.
2. Use the view header actions to refresh, open in an editor tab, or switch display language instantly.
3. Select one or more conversations to reveal the batch archive and delete toolbar.

### Source & Feedback

- GitHub: [zyw637/antigravity-chat-manager](https://github.com/zyw637/antigravity-chat-manager)
- Issues: [GitHub Issues](https://github.com/zyw637/antigravity-chat-manager/issues)
- License: [MIT](https://github.com/zyw637/antigravity-chat-manager/blob/main/LICENSE)

---

## 简体中文

轻量、零第三方依赖的 **Google Antigravity IDE** 侧边栏会话管理扩展，按项目与日期集中管理你的全部历史聊天记录。

### 功能特性

- **项目分类标签**：自动归类到「全部」、各 Antigravity 项目（如 `my-app`）与「无项目」，带实时数量角标。
- **时间分组与实时搜索**：按最近更新时间分为「今天」「昨天」「前天」「3天前」，支持按标题或会话 ID 快速检索。
- **批量归档与删除**：支持单选、分组全选、全选当前及 `Shift` 区间连选，一键批量归档、取消归档或永久删除（带二次确认弹窗）。
- **独立运行无需额外服务**：仅打开 Antigravity IDE 即可自动直连本地 `~/.gemini/antigravity/` 会话存储；若同时运行 Antigravity 2.0 的 `chat-manager` Sidecar，则自动优先走实时桥接接口。
- **多语言界面**：内置 6 种主流界面语言（默认自动跟随 IDE 显示语言，也可通过面板右上角地球图标或 `antigravityChatManager.language` 设置项一键实时切换）。
- **零外部依赖**：仅依赖 Node.js 原生内置模块（优先 `node:sqlite`，并兼容 `sqlite3` 命令行回退），无后台轮询。

### 使用说明

1. 安装后点击左侧活动栏的 **Chat Manager** 图标即可打开会话列表。
2. 点击面板右上角的刷新、标签页打开、地球（语言切换）图标即可快速刷新、全屏查看或切换界面语言。
3. 勾选多条会话后，顶部会自动展开批量操作栏。

### 源码与反馈

- GitHub 仓库：[zyw637/antigravity-chat-manager](https://github.com/zyw637/antigravity-chat-manager)
- 问题反馈：[Issues](https://github.com/zyw637/antigravity-chat-manager/issues)
- 开源协议：[MIT](https://github.com/zyw637/antigravity-chat-manager/blob/main/LICENSE)
