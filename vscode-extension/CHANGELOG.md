# Changelog

## 1.0.3

- Added a clear notice in the delete confirmation modal when running in offline local mode (deletion only removes local files and does not sync to the cloud).
- Automatically clean up orphaned ghost entries and child subagent records in local summary caches (`conversation_summaries.db` and `agyhub_summaries_proto.pb`) on refresh and delete.
- Normalized Windows `file:///` drive-letter URIs and improved file-write fallback reliability on Windows.

## 1.0.2

- Refined the batch selection bar with a cleaner rounded card style, pill selection counter, and compact icon-only Archive/Delete buttons with localized hover tooltips.

## 1.0.1

- New rainbow-gradient chat bubble extension icon and matching monochrome activity-bar SVG icon.
- Added preview screenshots to README for GitHub and Open VSX Marketplace.
- Project tabs (`All`, per-project, `No Project`), time grouping, search, batch archive/unarchive, and batch delete.
- Standalone Antigravity IDE local store support with automatic Sidecar bridge fallback.
- Built-in 6-language localization (English, 简体中文, 繁體中文, 日本語, 한국어, Español) with auto IDE detection and instant switching.
