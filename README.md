# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000）通用过渡/维护固件，运行在 p16 内核 + p18 rootfs，用于切换和刷写 p27/p28 上的 iNextOS。

- 当前 GPT：iNextOS 布局（p27 下载暂存区 + p28 rootfs）
- 可选系统：iNextOS 6.12 稳定版、iNextOS 6.18 快照版（Edge）
- 管理地址：`http://192.168.1.1`，默认用户 `root`，空密码

## 特性

- 基于 OpenWrt `openwrt-25.12` 最新 6.12 内核与亚瑟 DTS，保留 BTF/eBPF。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite。
- 内置 **服务 → 固件安装器**：提供 iNextOS 主 GPT、盘尾备份 GPT，以及 `curl`、`xz`、`e2fsprogs`、`kmod-fs-ext4` 等刷写工具链。
- 安装器自动下载目标系统的内核、rootfs 和刷写脚本，并按 `sha256sums.txt` 校验。
- 支持的 iNextOS 版本：
  - 6.12 稳定版：`ax1800pro-iNextOS`（每月 1 日 08:00 自动构建）
  - 6.18 快照版：`ax1800pro-iNextOS-edge`（每 7 天 / 每周一 08:00 自动构建）

## 刷入过渡固件

| 场景 | 文件 |
| --- | --- |
| 首次刷入或从其他系统切回 | U-Boot Web 刷 `transition-ax1800pro-factory.bin` |
| 已有过渡固件升级 | 刷 `transition-ax1800pro-sysupgrade.bin` |

## 刷入目标系统

开机后进入 **服务 → 固件安装器**，按两阶段流程操作。切换布局前请备份 p15 ART 和 eMMC 重要数据；写入 GPT 会改变 p27/p28 边界并丢失原有数据。

| 系统 | 适用版本 | p27 | p28 |
| --- | --- | --- | --- |
| iNextOS | 6.12 稳定版 / 6.18 快照版 | 3GiB 下载暂存区 | 约 224.48GiB rootfs |

6.12 与 6.18 共用同一 GPT 布局，区别只在第二步选择刷入哪个 Release。

1. 点击 **「1. 刷入 iNextOS GPT」**，写入主 GPT 和盘尾备份 GPT。
2. 手动重启（**服务 → 重启**），设备仍从 p16+p18 进入本过渡固件。
3. 回到 **服务 → 固件安装器**，在 iNextOS 卡片中选择版本并点击 **「2. 刷入此版本」**。安装器下载对应仓库最新 Release，校验 SHA256 后刷入 p16 内核和 p28 rootfs；下载工作区临时使用 p27，完成后自动清理并卸载。
4. 最后一项任务处理完会显示绿色「处理完成」提示，按提示手动重启进入目标系统。刷写期间不要断电，安装器不会自动重启。

页面会显示挂载/格式化、下载、SHA256 校验和写盘的分步进度与实时速度；原始日志在页面底部折叠显示。

SSH 等价操作：

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller gpt inextos
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start inextos-612   # 或 inextos-618
# 手动 reboot 进入目标系统
```

## 构建与发布

- 每月 1 日北京时间 08:00 自动构建；也可在 Actions 手动触发 `build-transition`，或推送非文档改动触发。
- 每次构建解析最新 OpenWrt `openwrt-25.12` 与 6.12 内核，并通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`、`luci-theme-vantage`；版本信息写入 `build-versions.txt` 和 Release 说明。
- 发布产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro-initramfs.itb`、iNextOS GPT（`gpt-inextos.bin` / `gpt-inextos-backup.bin`）及 `sha256sums.txt`。
- 构建完成后清理旧 Release、tag 和 Actions 记录，只保留最新一条。