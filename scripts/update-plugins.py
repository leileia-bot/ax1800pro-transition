#!/usr/bin/env python3
"""构建前把过渡固件内置插件更新到各自 GitHub 最新 Release。

- luci-app-daed-next (skylink9119/DaeStudio)：源码编译，更新版本与源码包 SHA256
- daestudio-runtime (daeuniverse/dae)：arm64 发行 zip，更新版本与 zip SHA256
- luci-theme-vantage (anothaDev/luci-theme-vantage)：同步上游 luci-theme-vantage 包目录
结果写入 $GITHUB_ENV / $GITHUB_STEP_SUMMARY，供后续构建与 Release 说明使用。
"""
import hashlib
import io
import json
import os
import pathlib
import re
import shutil
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOKEN = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or ""
HEADERS = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "ax1800pro-transition-plugin-updater",
}
if TOKEN:
    HEADERS["Authorization"] = f"Bearer {TOKEN}"


def log(msg):
    print(msg, flush=True)


def http_get(url, timeout=120):
    err = None
    for attempt in range(1, 4):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            err = exc
            log(f"WARN: 下载失败（第 {attempt} 次）: {url}: {exc}")
            time.sleep(3)
    raise RuntimeError(f"下载失败: {url}: {err}")


def latest_release(repo):
    data = http_get(f"https://api.github.com/repos/{repo}/releases/latest", timeout=30)
    rel = json.loads(data)
    tag = (rel.get("tag_name") or "").strip()
    if not tag:
        raise RuntimeError(f"{repo} 最新 Release 缺少 tag_name")
    return rel


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def set_makefile_var(text, key, value):
    pattern = rf"^{re.escape(key)}:?=.*$"
    if not re.search(pattern, text, re.M):
        raise RuntimeError(f"Makefile 缺少变量 {key}")
    return re.sub(pattern, f"{key}:={value}", text, count=1, flags=re.M)


def update_daestudio():
    repo = "skylink9119/DaeStudio"
    rel = latest_release(repo)
    tag = rel["tag_name"]
    ver = tag[1:] if tag.startswith("v") else tag
    url = f"https://codeload.github.com/{repo}/tar.gz/refs/tags/{tag}"
    data = http_get(url, timeout=180)
    digest = sha256_bytes(data)
    top = f"DaeStudio-{ver}"
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
        names = set(tf.getnames())
        required = [
            f"{top}/go.mod",
            f"{top}/cmd/daed-next",
            f"{top}/deploy/openwrt/daed-next.init",
            f"{top}/deploy/openwrt/daestudio.init",
            f"{top}/deploy/openwrt/daestudio.config",
            f"{top}/deploy/openwrt/luci.daestudio",
            f"{top}/deploy/openwrt/luci/menu.json",
            f"{top}/deploy/openwrt/luci/acl.json",
            f"{top}/deploy/openwrt/luci/view.js",
            f"{top}/htdocs/luci-static/resources/daestudio/clash_converter.js",
            f"{top}/htdocs/luci-static/resources/daestudio/yaml.mjs",
            f"{top}/htdocs/luci-static/resources/daestudio/YAML-LICENSE",
        ]
        missing = [n for n in required if n not in names]
        if missing:
            raise RuntimeError(f"DaeStudio 源码包结构异常，缺少 {missing[:5]}（tag={tag}）")
        gomod = tf.extractfile(f"{top}/go.mod").read().decode("utf-8", "replace")
        if "module daed-next" not in gomod:
            raise RuntimeError(f"DaeStudio go.mod 模块名不是 daed-next（tag={tag}）")
    mf = ROOT / "package/luci-app-daed-next/Makefile"
    text = mf.read_text(encoding="utf-8")
    text = set_makefile_var(text, "PKG_VERSION", ver)
    text = set_makefile_var(text, "PKG_RELEASE", "1")
    text = set_makefile_var(text, "PKG_SOURCE_URL", f"https://codeload.github.com/{repo}/tar.gz/refs/tags/{tag}?")
    text = set_makefile_var(text, "PKG_HASH", digest)
    mf.write_text(text, encoding="utf-8")
    log(f"DaeStudio: {tag} (PKG_VERSION={ver}, sha256={digest})")
    return ver


def update_dae():
    repo = "daeuniverse/dae"
    rel = latest_release(repo)
    tag = rel["tag_name"]
    ver = tag[1:] if tag.startswith("v") else tag
    asset = None
    for a in rel.get("assets") or []:
        if a.get("name") == "dae-linux-arm64.zip":
            asset = a
            break
    if not asset:
        raise RuntimeError(f"{repo} 最新 Release {tag} 缺少 dae-linux-arm64.zip")
    url = asset["browser_download_url"]
    data = http_get(url, timeout=180)
    digest = sha256_bytes(data)
    api_digest = (asset.get("digest") or "").strip()
    if api_digest.startswith("sha256:") and api_digest.split(":", 1)[1].lower() != digest:
        raise RuntimeError(f"dae arm64 zip SHA256 与 Release digest 不一致: {digest} != {api_digest}")
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        names = zf.namelist()
    base_names = {pathlib.PurePosixPath(n).name for n in names}
    for required in ("dae-linux-arm64", "geoip.dat", "geosite.dat"):
        if required not in base_names:
            raise RuntimeError(f"dae-linux-arm64.zip 中未找到 {required}: {names[:10]}")
    mf = ROOT / "package/daestudio-runtime/Makefile"
    text = mf.read_text(encoding="utf-8")
    text = set_makefile_var(text, "PKG_VERSION", ver)
    text = set_makefile_var(text, "PKG_RELEASE", "1")
    text = set_makefile_var(text, "PKG_SOURCE_URL", f"https://github.com/{repo}/releases/download/{tag}")
    text = set_makefile_var(text, "PKG_HASH", digest)
    mf.write_text(text, encoding="utf-8")
    log(f"dae: {tag} (PKG_VERSION={ver}, sha256={digest})")
    return ver


def update_vantage():
    repo = "anothaDev/luci-theme-vantage"
    rel = latest_release(repo)
    tag = rel["tag_name"]
    ver = tag[1:] if tag.startswith("v") else tag
    url = f"https://codeload.github.com/{repo}/tar.gz/refs/tags/{tag}"
    data = http_get(url, timeout=180)
    pkg_dir = ROOT / "package/luci-theme-vantage"
    tmp_root = pathlib.Path(tempfile.mkdtemp(prefix="vantage-"))
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
            tf.extractall(tmp_root, filter="data")
        candidates = list(tmp_root.glob("*/luci-theme-vantage"))
        if len(candidates) != 1:
            raise RuntimeError(f"Vantage 源码包中未找到唯一的 luci-theme-vantage 目录: {candidates}")
        src = candidates[0]
        mk = (src / "Makefile").read_text(encoding="utf-8", errors="replace")
        if "PKG_NAME:=luci-theme-vantage" not in mk or f"PKG_VERSION:={ver}" not in mk:
            raise RuntimeError(f"Vantage {tag} Makefile 版本/包名校验失败")
        staging = pkg_dir.parent / ".luci-theme-vantage.new"
        old = pkg_dir.parent / ".luci-theme-vantage.old"
        if staging.exists():
            shutil.rmtree(staging)
        if old.exists():
            shutil.rmtree(old)
        shutil.copytree(src, staging)
        pkg_dir.rename(old)
        shutil.rmtree(old)
        staging.rename(pkg_dir)
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)
    log(f"Vantage: {tag} (PKG_VERSION={ver}, 已同步 package/luci-theme-vantage)")
    return ver


def main():
    ds = update_daestudio()
    dae = update_dae()
    vantage = update_vantage()
    versions = {
        "PLUGIN_DAESTUDIO_VERSION": ds,
        "PLUGIN_DAE_VERSION": dae,
        "PLUGIN_VANTAGE_VERSION": vantage,
    }
    for k, v in versions.items():
        log(f"{k}={v}")
    gh_env = os.environ.get("GITHUB_ENV")
    if gh_env:
        with open(gh_env, "a", encoding="utf-8") as f:
            for k, v in versions.items():
                f.write(f"{k}={v}\n")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("\n### 插件版本（构建时自动解析最新 Release）\n")
            f.write(f"- DaeStudio panel (daed-next): `{ds}`\n")
            f.write(f"- dae core runtime: `{dae}`\n")
            f.write(f"- LuCI theme Vantage: `{vantage}`\n")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"ERROR: 更新插件失败: {exc}", file=sys.stderr)
        sys.exit(1)
