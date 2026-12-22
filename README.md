# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000）通用过渡/维护固件，运行在 p16 内核 + p18 rootfs，用于切换和刷写 p27/p28 上的 fnOS / iNextOS（各含 6.12 稳定版、6.18 快照版）。修改 p27/p28 的 GPT 不影响 p16/p18。

## 功能

- 基于 OpenWrt `openwrt-25.12` 最新 6.12 内核和亚瑟 DTS，保留 BTF/eBPF，全量 kmod 不裁剪。
- WiFi：ath11k + `wpad-openssl`，默认开启 5G（CN ch36 HE80）和 2.4G（CN ch1 HE20）。
- LuCI 主题：`luci-theme-vantage`。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite；不安装 OpenClash。
- 内置 **服务 → 固件安装器**：包含 fnOS / iNextOS 两份主 GPT 与盘尾备份 GPT，以及 `curl`、`xz`、`e2fsprogs`、`kmod-fs-ext4` 等刷写工具链；界面按 4 个版本分别展示介绍、最新 Release 与刷写入口：
  - fnOS 6.12 稳定版（`ax1800pro-fnos`，每月 1 日 08:00 自动构建）
  - fnOS 6.18 快照版（`ax1800pro-fnos-618`，每 7 天/每周一 08:00 自动构建）
  - iNextOS 6.12 稳定版（`ax1800pro-iNextOS`，每月 1 日 08:00 自动构建）
  - iNextOS 6.18 快照版（`iNextOS-618`，每 7 天/每周一 08:00 自动构建）
  目标系统的内核、rootfs 和脚本由安装器自动下载并按 `sha256sums.txt` 校验。

## 刷入本过渡固件

- 首次刷入或从其他系统切回：U-Boot Web 刷 `transition-ax1800pro-factory.bin`。
- 已有过渡固件升级：刷 `transition-ax1800pro-sysupgrade.bin`。
- 管理地址：`http://192.168.1.1`，默认用户 `root`，空密码。

## 刷入目标系统

开机后进入 **服务 → 固件安装器**，按两阶段流程操作。切换布局前备份 p15 ART 和 eMMC 重要数据；写入 GPT 会改变 p27/p28 边界并丢失原有数据。

| 系统 | 适用版本 | p27 | p28 |
| --- | --- | --- | --- |
| fnOS | 6.12 稳定版 / 6.18 快照版 | 15GiB rootfs | 约 212.48GiB 存储 |
| iNextOS | 6.12 稳定版 / 6.18 快照版 | 3GiB 下载暂存区 | 约 224.48GiB rootfs |

同一系统的 6.12 与 6.18 共用同一 GPT 布局，区别只在第二步选择刷入哪个 Release。

1. 选择系统后点击 **「1. 刷入 GPT」**，写入对应主 GPT 和盘尾备份 GPT。
2. 手动重启（**服务 → 重启**），设备仍从 p16+p18 进入本过渡固件。
3. 回到 **服务 → 固件安装器**，在对应系统卡片中选择要刷的版本（6.12 稳定版或 6.18 快照版），点击该版本的 **「2. 刷入此版本」**。安装器自动下载对应仓库最新 Release，校验 SHA256 后刷入 p16 内核和目标 rootfs：
   - fnOS 下载工作区临时使用 p28，完成后自动清理并卸载；写入 p27 rootfs。
   - iNextOS 下载工作区临时使用 p27，完成后同样自动清理并卸载；写入 p28 rootfs。
4. 最后一项任务处理完会显示绿色「处理完成」提示，按提示手动重启进入目标系统。刷写期间不要断电，安装器不会自动重启。

页面会显示下载、校验、挂载/格式化和写盘的分步进度与实时速度；原始日志在页面底部折叠显示。

SSH 等价操作：

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller gpt fnos         # 或 inextos
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start fnos-612   # 或 fnos-618 / inextos-612 / inextos-618
# 手动 reboot 进入目标系统
```

## 构建

- 每月 1 日北京时间 08:00 自动构建，也可在 Actions 手动触发 `build-transition`；推送非文档改动也会触发。
- 每次构建解析最新 OpenWrt `openwrt-25.12` 和 6.12 内核，并通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`、`luci-theme-vantage`；版本写入 `build-versions.txt` 和 Release 说明。
- 发布 `factory`、`sysupgrade`、`initramfs` 固件及两套 GPT；构建后清理旧 Release、tag 和 Actions 记录，只保留最新一条。