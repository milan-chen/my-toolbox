#!/usr/bin/env python3
"""构建「我的工具箱」Chrome 扩展（Manifest V3）。

产物：dist/chrome-extension/
用法：
    python3 build.py
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
CHROME_FILES = [
    "manifest.json",
    "app.html",
    "app.css",
    "app.js",
    "background.js",
    "regex-worker.js",
]


def validate_manifest(manifest: dict) -> None:
    if manifest.get("manifest_version") != 3:
        raise SystemExit("manifest_version 必须为 3")
    action = manifest.get("action") or {}
    # 设计如此：不配置 default_popup，点击图标由 background.js 的 action.onClicked 打开新标签页
    if action.get("default_popup"):
        raise SystemExit("不要配置 action.default_popup：点击扩展图标应在新标签页打开 app.html")
    permissions = set(manifest.get("permissions") or [])
    required = {"storage", "activeTab", "scripting", "contextMenus", "clipboardWrite"}
    missing = required - permissions
    if missing:
        raise SystemExit(f"manifest 缺少权限: {', '.join(sorted(missing))}")
    if not (manifest.get("background") or {}).get("service_worker"):
        raise SystemExit("manifest 缺少 background.service_worker")


def build_chrome_extension() -> Path:
    src_dir = SRC / "chrome"
    out_dir = DIST / "chrome-extension"
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    manifest = json.loads((src_dir / "manifest.json").read_text(encoding="utf-8"))
    validate_manifest(manifest)

    for name in CHROME_FILES:
        shutil.copy2(src_dir / name, out_dir / name)
    shutil.copy2(SRC / "core.js", out_dir / "core.js")
    shutil.copy2(SRC / "tools-core.js", out_dir / "tools-core.js")
    shutil.copytree(SRC / "tools", out_dir / "tools")
    shutil.copytree(src_dir / "icons", out_dir / "icons")
    return out_dir


def main() -> int:
    out_dir = build_chrome_extension()
    print(f"Chrome 扩展: {out_dir}")
    print("安装方式:    chrome://extensions -> 打开开发者模式 -> 加载已解压的扩展程序 -> 选择上面的目录")
    return 0


if __name__ == "__main__":
    sys.exit(main())
