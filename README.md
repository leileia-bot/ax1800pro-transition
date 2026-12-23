# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000 / IPQ6018 平台）的维护与刷机总入口仓库：集中负责 **双启动 U-Boot**、**过渡固件**、**GPT 分区模板与工具**；其余固件仓库只负责编译和发布固件资产。

## 仓库分工

| 仓库 | 职责 |
| --- | --- |
| **ax1800pro-transition（本仓库）** | 构建双启动 U-Boot、过渡/维护固件、GPT 分区模板与 `fwgpt` 工具；统一维护刷机流程 |
| ax1800pro-iNextOS | 只构建 iNextOS 6.12 稳定版固件资产（内核 + rootfs + 模块） |
| ax1800pro-iNextOS-edge | 只构建 iNextOS 6.18 快照版固件资产 |
| ax1800pro-iNextOS-mainline | 只构建 iNextOS 主线内核测试版资产 |
| ax1800pro-IMWrt | 只构建 IMWrt 固件（WiFi-YES / WiFi-NO）与同批 kmod |

**刷固件流程统一以本仓库为准**：其他仓库的 Release 只提供可刷写的固件文件，不再各自维护独立刷机步骤；iNextOS 各版本在过渡固件的「服务 → 固件安装器」中在线选择和刷写。

## 工作流与发布家族

| 工作流 | 文件 | 触发方式 | 发布家族 | 说明 |
| --- | --- | --- | --- | --- |
| `build-uboot` | `.github/workflows/build-uboot.yml` | 手动 / `uboot/**` 变更 | `uboot-ax1800pro-dualboot-*` | 构建双启动 U-Boot |
| `build-gpt` | `.github/workflows/build-gpt.yml` | 手动 / `repartition/gpt/**`、`package/fwgpt/**` 变更 | `gpt-ax1800pro-*` | 校验 GPT 模板、编译 `fwgpt`、发布 GPT 模板与工具 |
| `build-transition` | `.github/workflows/build.yml` | **每月 1 日北京时间 08:00** / 手动 / 非忽略改动 | `transition-ax1800pro-*` | 只构建过渡固件；内嵌当前仓库的 GPT 模板与 `fwgpt` 源码 |

- **U-Boot 与 GPT 工作流都没有定时任务**，不参与每月 1 日的自动构建；过渡固件每月自动构建只重编过渡固件本身。
- 每次构建后按发布家族分别保留最新一条 Release/Tag（过渡固件、U-Boot、GPT 三个家族互不影响）。

## 统一刷机流程

### 目标系统一览

| 系统 | 变体 / 仓库 | 说明 |
| --- | --- | --- |
| iNextOS | 6.12 稳定版：`ax1800pro-iNextOS` | OpenWrt 25.12 + 6.12 |
| iNextOS | 6.18 快照版：`ax1800pro-iNextOS-edge` | OpenWrt master + 6.18，每周一自动构建 |
| iNextOS | 主线测试版：`ax1800pro-iNextOS-mainline` | 独立主线内核资产，实验性质；刷写仍以本仓库流程为准 |
| IMWrt | WiFi-YES / WiFi-NO：`ax1800pro-IMWrt` | 见下方「IMWrt 单独说明」 |

### 刷前准备

- 备份 p15 ART 和 eMMC 重要数据。
- 写入 GPT 会改变 p27/p28 边界，p27/p28 原有数据会在安装目标系统时被清空。
- 电脑能访问 GitHub（过渡固件安装器需要下载目标系统 Release）。

### 刷入过渡固件

| 场景 | 文件 |
| --- | --- |
| 首次刷入或从其他系统切回 | U-Boot Web 刷 `transition-ax1800pro-factory.bin` |
| 已有过渡固件升级 | 刷 `transition-ax1800pro-sysupgrade.bin` |

管理地址：`http://192.168.1.1`，默认用户 `root`，空密码。

### 安装 iNextOS（6.12 / 6.18）

开机进入 **服务 → 固件安装器**，按两阶段流程操作：

1. 点击 **「1. 刷入 GPT（iNextOS / IMWrt 共用）」**，由 `fwgpt adjust` 按实际 eMMC 容量生成并写入主 GPT 和盘尾备份 GPT（p1–p27 固定，p27 固定 3GiB，p28 自动填满剩余空间，64G/128G/256G 自适应）。
2. 手动重启（**服务 → 重启**），设备仍从 p16+p18 进入过渡固件。
3. 回到 **服务 → 固件安装器**，选择 **iNextOS**（6.12 稳定版或 6.18 快照版），点击 **「2. 刷入此版本」**。安装器会先格式化 p27 和 p28，再自动下载对应仓库最新 Release、校验 SHA256，刷入 p16 内核和 p28 rootfs；p27 仅作下载暂存，完成后清理并卸载。
4. 刷写期间不要断电；完成后按页面提示手动重启进入 iNextOS。

页面会显示分区格式化、下载、SHA256 校验、解压和写盘的分步进度与实时速度；原始日志在页面底部折叠显示。

### 统一刷写注意事项（双启动 U-Boot）

- 双启动 U-Boot 的 Web failsafe 固件页可选择刷写目标槽：槽 A 写 `0:HLOS`+`rootfs`（p16），槽 B 写 `0:HLOS_1`+`rootfs_1`（p17）；详细说明见 [`uboot/README.md`](uboot/README.md)。
- 当前线上过渡固件和 GPT 模板仍是旧布局；新版双启动 GPT（p16/p17 扩容、p18/p20 命名互换）和过渡安装器自动切槽（安装 iNextOS 后只写 p16+p28、保留 p17 过渡内核并切回槽 A）需一起重新构建发布后，槽 B 流程才完整可用。

## IMWrt 单独说明

IMWrt 的刷写同样通过本仓库过渡固件的 **服务 → 固件安装器** 完成，但安装行为与 iNextOS 不同：

- 入口选择 **IMWrt WiFi-YES** 或 **IMWrt WiFi-NO**，安装器会自动取 `ax1800pro-IMWrt` 对应变体的最新时间戳 Release。
- 安装器先格式化 p27 和 p28，再下载 sysupgrade 与同批 `kmod-*.zip`，解压 kmod 到 `/mnt/mmcblk0p27/` 根目录（保留 `packages/`，供开机后的 `file:///mnt/mmcblk0p27/packages/packages.adb` 本地离线源使用）。
- 由 `sysupgrade -n -p --no-provisioning` 写入 p16 内核和 p18 rootfs，并**自动重启**；p28 保持为空 ext4 数据盘，开机自动挂载到 `/mnt/mmcblk0p28`。
- 变体差异、首次使用配置、kmod 离线源和构建细节见 [`ax1800pro-IMWrt`](https://github.com/leileia-bot/ax1800pro-IMWrt) 仓库 README。

## SSH 等价操作（过渡固件内）

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller gpt inextos
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start inextos-612   # 或 inextos-618
/usr/sbin/fwinstaller start imwrt-yes     # 或 imwrt-no；默认取最新时间戳 Release
# iNextOS：手动 reboot 进入目标系统；IMWrt：sysupgrade 自动重启
```

## 双启动 U-Boot

- 源码补丁位于 `uboot/patches/0001-failsafe-dual-boot-slot.patch`，说明见 `uboot/README.md`；由 `.github/workflows/build-uboot.yml` 自动构建并发布 `uboot-ax1800pro-dualboot-*` Release，**无定时任务**。
- Web failsafe 固件刷写页新增刷写目标槽（槽 A `0:HLOS`+`rootfs`，槽 B `0:HLOS_1`+`rootfs_1`）以及启动槽切换按钮；`/bootslot` 接口读写 `bootconfig`。
- 槽 B 配合 GPT：p18 命名 `rootfs_1`、p20 命名 `rootfs`、p17 扩容至 64MiB，用于从 p17 启动 p18 过渡 rootfs；GPT 模板与安装器随下一轮修改同步。
- 过渡安装器安装 iNextOS 时只写 p16+p28、保留 p17 过渡内核，完成后用 `fwgpt bootslot 0` 自动切回槽 A；因此从 p17 过渡固件安装完 iNextOS 重启即进入 p16，无需再次进 U-Boot 切槽（需使用重新构建后的过渡固件，当前已发布过渡固件仍是旧版）。

## 过渡固件说明

- 基于 OpenWrt `openwrt-25.12` 最新 6.12 内核与亚瑟 DTS，保留 BTF/eBPF/KPROBES。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite。
- 内置 **服务 → 固件安装器**：使用本地 `fwgpt` 按 `/sys/class/block/mmcblk0/size` 动态生成主/备份 GPT，并提供 `curl`、`xz`、`unzip`、`e2fsprogs`、`kmod-fs-ext4` 等工具链。
- 每次安装目标系统前都会先格式化 p27 和 p28；支持 iNextOS 6.12 稳定版、iNextOS 6.18 快照版、IMWrt WiFi-YES / WiFi-NO。
- `build-transition` 每月 1 日北京时间 08:00 自动解析最新 OpenWrt `openwrt-25.12`、6.12 内核，并通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`、`luci-theme-vantage`；版本信息写入 `build-versions.txt` 和 Release 说明。
- 过渡固件 Release 产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro-initramfs.itb`、`build-versions.txt`、`openwrt-commit.txt` 及 `sha256sums.txt`。GPT 模板/布局说明与 `fwgpt` 工具由 `build-gpt` 单独发布。

## GPT 分区工作流

- `.github/workflows/build-gpt.yml` 单独构建 GPT 模板与 `fwgpt` 工具，触发条件为手动 `workflow_dispatch` 或 `repartition/gpt/**`、`package/fwgpt/**`、校验脚本变更；**没有定时任务，不参与每月 1 日自动构建**。
- 产物发布在 `gpt-ax1800pro-*` Release：GPT 模板 `gpt-inextos-template.bin`、布局说明 `gpt-layout.txt`、`fwgpt`（Linux x86_64 测试/生成用）、`fwgpt.c`、`gpt-validate.txt`、`build-info.txt`、`sha256sums.txt`。
- 工作流内本地校验：在 64G/128G/256G 测试扇区数上运行 `fwgpt adjust`，校验主/备份 GPT 头部 CRC、条目 CRC、p1–p27 不变及 p28 结束边界；并运行 `bootslot` 回归测试。
- 实际设备上仍由过渡固件安装器调用 `fwgpt adjust` 按真实 eMMC 容量生成并写入 GPT，不依赖固定容量的 GPT 二进制。
