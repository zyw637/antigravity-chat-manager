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

> Unofficial community extension for Google Antigravity IDE and Antigravity 2.0.

A lightweight, zero-dependency conversation manager for **Google Antigravity IDE** and **Antigravity 2.0**. Browse, search, batch archive, and batch delete your chat history by project and date directly from the IDE sidebar.

### Features

- **Project Tabs**: Automatically organizes conversations into `All`, individual project tabs (e.g., `my-app`), and `No Project`, with live item count badges.
- **Time Grouping & Search**: Sorts conversations by latest activity into Today, Yesterday, 2 Days Ago, and 3+ Days Ago, with instant filtering by title or conversation ID.
- **Batch Operations**: Supports single select, group select, select all, and `Shift`-range select for one-click batch archive, unarchive, and permanent deletion (with confirmation modal).
- **Standalone IDE Mode**: Works out of the box in Antigravity IDE by reading local `~/.gemini/antigravity/` storage directly without requiring Antigravity 2.0. Automatically prefers the local Sidecar bridge for live RPC sync when Antigravity 2.0 is running.
- **Multi-Language UI**: Built-in support for 6 mainstream UI languages (follows IDE display language automatically by default, with one-click live switching via the globe icon in the panel header or the `antigravityChatManager.language` setting).
- **Zero External Dependencies**: Uses Node.js built-ins only (`node:sqlite` with `sqlite3` CLI fallback) with no background polling.

### Installation

#### Option 1: Open VSX Marketplace (Recommended)

1. Open **Antigravity IDE**.
2. Open the **Extensions** view (`Cmd+Shift+X` / `Ctrl+Shift+X`).
3. Search for **`Antigravity Chat Manager`** (or `zyw637.antigravity-chat-manager`) and click **Install**.

#### Option 2: Install `.vsix` from GitHub Releases

1. Download the latest `antigravity-chat-manager.vsix` from [Releases](https://github.com/zyw637/antigravity-chat-manager/releases).
2. In Antigravity IDE, open the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`) and run **`Extensions: Install from VSIX...`**.

#### Optional: Antigravity 2.0 Auxiliary Pane Plugin

If you also want the Chat Manager panel inside the **Antigravity 2.0** desktop app:

1. Copy `plugin.json`, `assets/`, and `sidecars/` into `~/.gemini/config/plugins/chat-manager/`.
2. Enable **Chat Manager** in **Customizations → Plugins**.

### Development & Release

#### Run Unit Tests

Requires Node.js 22+:

```bash
node --test test/unit.test.mjs
```

#### Automated Release (GitHub Actions → Open VSX + GitHub Releases)

1. Update `"version"` in `vscode-extension/package.json` and update `vscode-extension/CHANGELOG.md`.
2. Push a matching Git tag:

```bash
git tag v1.0.1
git push origin main --tags
```

GitHub Actions automatically runs unit tests, packages the `.vsix`, publishes to Open VSX using the `OVSX_PAT` repository secret, and creates a GitHub Release.

### License

[MIT](https://github.com/zyw637/antigravity-chat-manager/blob/main/LICENSE)

---

## 简体中文

轻量、零第三方依赖的 **Google Antigravity IDE** 与 **Antigravity 2.0** 会话管理扩展，支持在侧边栏按项目和日期集中浏览、搜索、批量归档和批量删除所有历史会话。

### 功能特性

- **项目分类标签**：自动将全部会话归类到「全部」、各项目标签（如 `my-app`）以及「无项目」，并实时展示数量角标。
- **时间分组与搜索**：按最近更新时间倒序，自动分为「今天」「昨天」「前天」「3天前」四个分组，支持按标题和会话 ID 实时过滤。
- **多选批量操作**：支持单选、分组全选、全选当前以及 `Shift` 区间连选，可一键批量归档、取消归档或永久删除（带二次确认弹窗）。
- **IDE 独立运行**：仅打开 Antigravity IDE 时会自动直连本地 `~/.gemini/antigravity/` 会话存储，无需启动 Antigravity 2.0；若同时运行 Antigravity 2.0 与 Sidecar 插件，则自动优先通过本地桥接接口实时同步。
- **多语言界面**：内置 6 种主流界面语言（默认自动跟随 IDE 显示语言，也可通过面板右上角地球图标或 `antigravityChatManager.language` 设置项一键实时切换）。
- **零外部依赖**：仅使用 Node.js 内置能力（优先 `node:sqlite`，兼容 `sqlite3` 命令行回退），无后台轮询，资源占用极低。

### 安装方式

#### 方式一：Open VSX 扩展商店（推荐）

1. 打开 **Antigravity IDE**。
2. 进入左侧 **扩展（Extensions）** 面板（`Cmd+Shift+X` / `Ctrl+Shift+X`）。
3. 搜索 **`Antigravity Chat Manager`**（或 `zyw637.antigravity-chat-manager`）并点击安装。

#### 方式二：通过 GitHub Releases 手动安装 `.vsix`

1. 前往 [Releases](https://github.com/zyw637/antigravity-chat-manager/releases) 下载最新版本的 `antigravity-chat-manager.vsix`。
2. 在 Antigravity IDE 中打开命令面板（`Cmd+Shift+P` / `Ctrl+Shift+P`），执行 **`Extensions: Install from VSIX...`** 选择文件安装。

#### 可选：Antigravity 2.0 桌面端辅助栏插件

如果希望在 **Antigravity 2.0** 桌面端右侧辅助栏中也使用 Chat Manager：

1. 将仓库中的 `plugin.json`、`assets/` 和 `sidecars/` 复制到 `~/.gemini/config/plugins/chat-manager/`。
2. 在 Antigravity 的 **Customizations → Plugins** 中启用 **Chat Manager**。

### 开发与发布

#### 运行单元测试

需要 Node.js 22 及以上版本：

```bash
node --test test/unit.test.mjs
```

#### 自动发版（GitHub Actions → Open VSX + GitHub Releases）

1. 更新 `vscode-extension/package.json` 中的 `version` 字段与 `vscode-extension/CHANGELOG.md`。
2. 推送对应版本的 Git 标签：

```bash
git tag v1.0.1
git push origin main --tags
```

GitHub Actions 会自动运行单元测试、打包 `.vsix`、使用仓库 Secret `OVSX_PAT` 发布到 Open VSX，并自动创建 GitHub Release。

### 开源协议

[MIT](https://github.com/zyw637/antigravity-chat-manager/blob/main/LICENSE)
