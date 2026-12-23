# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000）通用过渡/维护固件，运行在 p16 内核 + p18 rootfs，用于按实际 eMMC 容量重建 GPT，并向 p27/p28（iNextOS）或 p16/p18（IMWrt）刷写目标系统。

- 兼容 GPT：p1–p27 固定，p27 固定 3GiB；p28 自动填满实际 eMMC 剩余空间（64G / 128G / 256G 自适应）
- 可选系统：iNextOS 6.12 稳定版、iNextOS 6.18 快照版、IMWrt WiFi-YES、IMWrt WiFi-NO
- 管理地址：`http://192.168.1.1`，默认用户 `root`，空密码

## 特性

- 基于 OpenWrt `openwrt-25.12` 最新 6.12 内核与亚瑟 DTS，保留 BTF/eBPF。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite。
- 内置 **服务 → 固件安装器**：保留 GPT 分区安装能力，使用本地 `fwgpt` 按 `/sys/class/block/mmcblk0/size` 动态生成主/备份 GPT，并提供 `curl`、`xz`、`unzip`、`e2fsprogs`、`kmod-fs-ext4` 等工具链。
- 每次安装目标系统前都会先格式化 p27 和 p28，保证工作区与数据盘干净。
- iNextOS：自动下载内核、rootfs 和安装脚本，按 Release 的 `sha256sums.txt` 校验 SHA256 后刷入 p16 内核和 p28 rootfs；完成后不自动重启。
- IMWrt：从 `ax1800pro-IMWrt` 各变体最新时间戳 Release 下载 sysupgrade 与同批 kmod，校验 tar/zip 完整性；kmod 解压到 `/mnt/mmcblk0p27/` 根目录并保留 `packages/`；再由 `sysupgrade -n -p --no-provisioning` 刷入 p16 内核和 p18 rootfs，完成后自动重启。
- 支持的版本：
  - iNextOS 6.12 稳定版：`ax1800pro-iNextOS`（每月 1 日 08:00 自动构建）
  - iNextOS 6.18 快照版：`ax1800pro-iNextOS-edge`（每 7 天 / 每周一 08:00 自动构建）
  - IMWrt：`ax1800pro-IMWrt` 的 `ax1800pro-wifi-yes` / `ax1800pro-wifi-no`（各自独立 Release）

## 刷入过渡固件

| 场景 | 文件 |
| --- | --- |
| 首次刷入或从其他系统切回 | U-Boot Web 刷 `transition-ax1800pro-factory.bin` |
| 已有过渡固件升级 | 刷 `transition-ax1800pro-sysupgrade.bin` |

## 刷入目标系统

开机后进入 **服务 → 固件安装器**，按两阶段流程操作。写入 GPT 前请备份 p15 ART 和 eMMC 重要数据；GPT 只调整 p28 结束位置（p1–p27 不变），但 p27/p28 原有数据会在安装时被清空。

| 系统 | 适用版本 | p27（3GiB） | p28（实际剩余空间） | 刷后动作 |
| --- | --- | --- | --- | --- |
| iNextOS | 6.12 稳定版 / 6.18 快照版 | 下载暂存区，完成后清空 | ext4 rootfs | 手动重启 |
| IMWrt | WiFi-YES / WiFi-NO | 保留 kmod 的 `packages/` 离线源 | 空 ext4 数据盘，开机自动挂载 | 自动重启 |

所有系统共用同一 GPT 布局：p27 固定 3GiB，p28 按机器实际容量（64G/128G/256G）自动填满剩余空间。

1. 点击 **「1. 刷入 GPT（iNextOS / IMWrt 共用）」**，按当前 eMMC 容量生成并写入主 GPT 和盘尾备份 GPT。
2. 手动重启（**服务 → 重启**），设备仍从 p16+p18 进入本过渡固件。
3. 回到 **服务 → 固件安装器**，选择要刷入的版本并点击 **「2. 刷入此版本」**。安装器会先格式化 p27 和 p28：
   - **iNextOS**：下载最新 Release，校验 SHA256，刷入 p16 内核和 p28 rootfs；p27 临时下载目录完成后清理并卸载。最后显示「处理完成」后按提示手动重启。
   - **IMWrt**：下载该变体最新 Release 的 sysupgrade 和同批 kmod，解压 kmod 到 `/mnt/mmcblk0p27/`（保留 `packages/`，供启动后的 `file:///mnt/mmcblk0p27/packages/packages.adb` 本地源使用），然后由 `sysupgrade` 写入 p16 内核和 p18 rootfs并自动重启；p28 保持空数据盘。
4. 刷写期间不要断电。iNextOS 不自动重启，IMWrt 由 sysupgrade 完成后自动重启。

页面会显示分区格式化、下载、SHA256 校验、解压和写盘的分步进度与实时速度；原始日志在页面底部折叠显示。

SSH 等价操作：

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller gpt inextos
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start inextos-612   # 或 inextos-618
/usr/sbin/fwinstaller start imwrt-yes     # 或 imwrt-no；默认取最新时间戳 Release
# iNextOS：手动 reboot 进入目标系统；IMWrt：sysupgrade 自动重启
```

## 构建与发布

- 每月 1 日北京时间 08:00 自动构建；也可在 Actions 手动触发 `build-transition`，或推送非文档改动触发。
- 每次构建解析最新 OpenWrt `openwrt-25.12` 与 6.12 内核，并通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`、`luci-theme-vantage`；版本信息写入 `build-versions.txt` 和 Release 说明。
- 发布产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro-initramfs.itb`、`gpt-layout.txt` 及 `sha256sums.txt`。GPT 二进制不再作为固定资产发布，统一由安装器按实际容量生成。
- 构建完成后清理旧 Release、tag 和 Actions 记录；按发布家族分别保留最新一条（过渡固件 `transition-ax1800pro-*`、双启动 U-Boot `uboot-ax1800pro-dualboot-*`）。

## 双启动 U-Boot

- 源码补丁位于 `uboot/patches/0001-failsafe-dual-boot-slot.patch`，说明见 `uboot/README.md`；由 `.github/workflows/build-uboot.yml` 自动构建并发布 `uboot-ax1800pro-dualboot-*` Release。
- Web failsafe 固件刷写页新增刷写目标槽（槽 A `0:HLOS`+`rootfs`，槽 B `0:HLOS_1`+`rootfs_1`）以及启动槽切换按钮；`/bootslot` 接口读写 `bootconfig`。
- 槽 B 配合 GPT：p18 命名 `rootfs_1`、p20 命名 `rootfs`、p17 扩容至 64MiB，用于从 p17 启动 p18 过渡 rootfs；GPT 模板与安装器随下一轮修改同步。
- 过渡安装器安装 iNextOS 时只写 p16+p28、保留 p17 过渡内核，完成后用 `fwgpt bootslot 0` 自动切回槽 A；因此从 p17 过渡固件安装完 iNextOS 重启即进入 p16，无需再次进 U-Boot 切槽（需使用重新构建后的过渡固件，当前已发布过渡固件仍是旧版）。