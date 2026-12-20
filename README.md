# ziyong

> **个人自用固件仓库，不对外提供支持，不保证兼容性与可用性。**

京东云亚瑟 AX1800 Pro（`jdcloud_re-ss-01`，qualcommax / ipq60xx，IPQ6000 四核 A53，1GB RAM / eMMC / 1×USB3.0）的 ImmortalWrt 固件仓库。源码基线 **`immortalwrt/immortalwrt` master**，单一栈路线：**无 NSS**、开源 `ath11k-ahb`、nftables/fw4、`dnsmasq-full`、apk 包后端。

**当前快照**（2026-12-13）

| 项 | 值 |
|---|---|
| 固件构建提交 | `984d98f`（文档提交不含编译，HEAD 会继续前进） |
| 最近整编 | run `48815515533`，YES / NO 双 success |
| WiFi 变体产物 | sysupgrade **34.3 MB**、initramfs 36.0 MB、249 个包 |
| NoWiFi 变体产物 | sysupgrade **31.6 MB**、initramfs 33.0 MB、235 个包 |
| 主题 | Vantage v1.3.3（首启即生效，bootstrap 留作回退） |
| 代理面板 | DaeStudio（`daed-next` v2.0.9）+ dae v2.1.3 内核与分流库，全量入镜像 |

## 两套变体

| 变体 | 配置名 | 差异 |
|---|---|---|
| WiFi-YES | `ax1800pro-wifi-yes` | 无线栈完整；无线固件用上游默认 `ath11k-firmware-ipq6018`，`wpad-openssl` 作 AP/STA 提供者 |
| WiFi-NO | `ax1800pro-wifi-no` | 只剔无线驱动族 / 无线固件 / 板级校准；保留 `cfg80211`、`mac80211` 空协议栈与 `iw`/`regdb`，LuCI 网络页正常，但不产生无线设备；有线、USB、存储、代理链不动 |

## 技术栈

| 项 | 选择 |
|---|---|
| 源码 | `immortalwrt/immortalwrt` `master`，内核随源码浮动（当前 6.18.66）；不钉 commit |
| 加速 | 纯软件：`qca-nss-*`、`kmod-nss-wifi-drv`、NSS 固件全关 |
| 防火墙 / DNS | `firewall4` + `nftables-json`；`dnsmasq-full` 独占 53 |
| 包后端 | apk（APKv3 体系，`apk-openssl` 钉 openssl 后端，剔 mbedtls / wolfssl 变体） |
| iproute2 | `ip-full` 替换默认 `ip-tiny`（同 PROVIDES=ip，互斥）；`tc` 保持默认 |
| 主题 | `luci-theme-vantage` v1.3.3，包内 uci-defaults 首装写 `luci.main.mediaurlbase=/luci-static/vantage`，重装不覆盖管理员选择 |
| 代理 | `daed-next`（Go 源码编译面板，`:2023`）+ `luci-app-daed-next`（LuCI 入口 / ubus）+ `daestudio-runtime`（dae v2.1.3 内核 + geoip/geosite + `/etc/init.d/dae`） |
| 分区 | 内核槽 **12M**（12288k，workflow 打补丁）；rootfs 走 squashfs；**本机已刷 2G 大分区**，镜像体积不受原厂 eMMC 分区表限制 |
| 内存 | `zram-swap`（默认内存一半，1GB → 512MiB，不写死小值） |
| BTF | 保留完整调试信息 + `.BTF` 段（`DEBUG_INFO_REDUCED` 必须关）；dae 的 CO-RE 依赖它 |
| Feeds | 精选 packages / luci / routing；不拉 telephony / video / pon |
| 诊断底座 | `xdp-sockets-diag`、`inet-diag`、`netlink-diag`；`xdp-sockets-diag` 必须连 `CONFIG_KERNEL_XDP_SOCKETS=y` 一起钉，否则被 defconfig 静默丢弃 |

## 固件内容

- **中文 / LuCI**：`luci`、`luci-ssl`、`luci-i18n-base-zh-cn`、`LUCI_LANG_zh_Hans`、`luci-theme-bootstrap`（回退）、`luci-app-firewall`
- **主题**：`luci-theme-vantage`
- **包管理**：`luci-app-package-manager`（图形装卸 / 源管理）
- **代理栈**：
  - `daed-next`：`/usr/bin/daed-next`、`/etc/init.d/daed-next`（procd，`:2023`）、`/etc/init.d/daestudio`、`/etc/config/daestudio`
  - `luci-app-daed-next`：「服务 → DaeStudio 面板」、`/usr/libexec/rpcd/luci.daestudio`、静态资源
  - `daestudio-runtime`：`/usr/bin/dae`（34MB）、`/usr/share/dae/{geoip,geosite}.dat`（25MB）、`/etc/init.d/dae`、`/etc/config/dae`
  - 底座 kmod 全 `=y`：`kmod-tun`、`kmod-nft-tproxy`、`kmod-sched-bpf`、`kmod-veth`（`kmod-sched-core`、`kmod-inet-diag` 原本就在）
  - 运行期依赖已钉：`curl` + `libcurl4`（订阅抓取）、`ca-bundle`（证书）、`cgi-io`（面板上传）
- **网页终端**：`ttyd`、`luci-app-ttyd`、`luci-i18n-ttyd-zh-cn`
- **QoS**：`luci-app-sqm`、`sqm-scripts`（纯用户态 + tc + cake + ifb）
- **命令行工具**：`wget-ssl`、`curl`、`ucode-mod-math`、`flock`、`coreutils`(+`timeout`)、`jsonfilter`、`ca-bundle`、`openssl-util`、`coreutils-base64`
- **存储 / 内存**：`block-mount`、`usb-storage`(+`uas`)、ext4/vfat/exfat/ntfs3、`e2fsprogs`、`zram-swap`

已移除、不再编进固件的：MaoFan 四件套、`luci-theme-argon`、`luci-app-daede` / `daed`、`luci-app-openclash`、`luci-compat`。

## 刷机与首次使用

- 产物只有 `*squashfs-sysupgrade.bin` 和 `*initramfs-uImage.itb`，**本 target 不产 `factory.bin`**。日常 LuCI 系统 → 备份/升级刷 sysupgrade；救砖走 U-Boot 内存启动 initramfs。
- 首次刷入大分区镜像建议**不勾保留配置**：包结构变化较大（代理栈整替换），旧 `/etc/config` 里的 daed / openclash 残留没有意义。
- 首次开机后：
  1. 设 root 密码（LuCI 首页黄条或 `passwd`）
  2. 无线 SSID / 密码在「网络 → 无线」；`wifi-default` 已预置首启落参
  3. 面板：LuCI「服务 → DaeStudio 面板」，或直接 `http://192.168.1.1:2023`
- **DaeStudio 使用要点**
  - 内核已内置，不需要联网自举；面板里选 LAN 网卡 → 导订阅 / 节点 → 保存应用，dae 才会真正起
  - 配置落 `/etc/dae/config.dae`（面板写）、`/etc/config/daestudio`（面板选项），节点与快照在 `/etc/dae/daed-next`
  - `/etc/init.d/dae` 在缺配置或无 `/sys/kernel/btf/vmlinux` 时**静默不启动**，不是故障
  - 日志：`/var/log/dae/dae.log`；面板起不来看 `logread | grep daed-next`
  - `:2023` 只应在 LAN 侧访问，别在 WAN 上放行

## 构建入口

编译逻辑全在公用核心，入口只负责选配置 / 拉矩阵。**没有 push / pull_request 触发，也没有定时任务**，两个入口都手动 `workflow_dispatch`。

| 工作流 | 作用 |
|---|---|
| `WRT-TEST` | 单选入口，下拉 YES / NO 编一个；`TEST=true` 时只出 `.config` 做冲突筛查（约 3 分钟） |
| `QCA-ALL` | 并行入口，matrix 同时跑 YES + NO，一次出两套（月度 cron 已注释，避免无人值守占 runner） |
| `WRT-CORE` | `workflow_call` 公用核心，不在 Actions 页面直接运行 |

入口参数：`CONFIG`（变体，仅 WRT-TEST 下拉）、`SOURCE` / `BRANCH`（默认 `immortalwrt/immortalwrt` / `master`）、`PACKAGE`（逐行转成 `CONFIG_PACKAGE_<pkg>=y`，留空不追加）、`TEST`（只出配置）。

**Release 策略**：每变体各自发 Release，tag 为 `{config}-YYYYMMDD-HHMMSS`（北京时间）；每变体只保留最近 2 个时间戳 Release，更早的连同 tag 由工作流清理；`{config}-latest` 浮动指向最新一批。

编译核心的固定动作：源码浅克隆 → 精选 feeds（剔除 telephony/video/pon）→ 拷本地包前按包名清掉 feed 同名符号链接 → 内核槽补丁到 12M → 板级 DTS / 变体断言 → kmod 依赖闭环 → 编译 → 实测内核体积（超 12M 直接阻断发版）→ 收集固件与离线 kmod 包 → 发 Release。

## kmod 强校验体系

四张基准表按**实测回填**，任何一环对不上就 `exit 1` 阻断发版，不靠模糊数值判断。

| 表 / 脚本 | 作用 |
|---|---|
| `Config/target_kmod.txt`（486 / NO 471） | kmod 包名基准（85=y + 401=m） |
| `Config/target_builtin.txt`（212） | 内建（y）包基准 |
| `Config/target_module.txt`（657 / NO 643） | 独立模块基准 |
| `Config/kmod-cut-extra.txt` | 无硬件驱动的精确剔除名单 |
| `Scripts/kmod-verify.py` | `.mk` 反推口径三表复核（离线） |
| `Scripts/kmod-verify-artifacts.py` | 产物实测三表强校验（CI 阻断，NO 豁免无线族） |
| `Scripts/verify-pins.py` | 显式 `=y` 钉选两层落地校验：`--stage cfg` 查 `.config`，`--stage manifest` 查固件 `manifest` |
| `Scripts/kmod-audit.py` / `kmod-exports.py` / `kmod-closure.py` / `kmod-allmods.py` | 三路 `.ko` 对账、导出符号回填、包级闭环、候选 kmod 展开 `=m` |
| `Scripts/kmod-screen.py` / `kmod-symbol-audit.py` | 依赖图筛查与符号级对账（只读，不进自动流程） |

方法论、四表数据流与离线复跑命令见 `Config/kmod-audit-guide.md`。

## 目录结构

```
.github/workflows/WRT-CORE.yml        公用编译核心（workflow_call）
.github/workflows/WRT-TEST.yml        单选入口（下拉 YES/NO，可 TEST）
.github/workflows/QCA-ALL.yml         并行入口（matrix 双变体，无定时）

Config/ax1800pro-base.txt             共用基线（平台/设备/主题/代理栈/U盘/ZRAM/SQM…）
Config/ax1800pro-wifi-yes.txt         WiFi 变体碎片（wpad-openssl）
Config/ax1800pro-wifi-no.txt          NoWiFi 窄裁碎片（剔无线族，留空协议栈）
Config/target_kmod.txt                kmod 包名基准表（486 / NO 471）
Config/target_builtin.txt             内建包基准表（212）
Config/target_module.txt              独立模块基准表（657 / NO 643）
Config/kmod-cut-extra.txt             无硬件驱动精确剔除名单
Config/kmod-audit-guide.md            kmod 隐式依赖与 .ko 对账体系说明

Scripts/kmod-*.py                     kmod 五件套：展开 / 闭环 / 反提 / 对账 / 强校验
Scripts/verify-pins.py                钉选包两层落地校验（CI 阻断）

package/luci-theme-vantage            Vantage 主题外壳（本地打包，v1.3.3）
package/luci-app-daed-next            DaeStudio 面板（daed-next v2.0.9，源码编译）+ LuCI 入口
package/daestudio-runtime             dae v2.1.3 内核 + geoip/geosite + /etc/init.d/dae（官方 arm64 包）

files/etc/config/fstab                p27 数据盘开机自动挂载（/dev/mmcblk0p27 → /mnt/mmcblk0p27）
files/etc/init.d/wifi-default         首启无线预置（START=98，no 变体剔除）
files/etc/init.d/usb-repo             U 盘离线源开机入口（S96）
files/usr/sbin/usb-repo-scan          U 盘自动化核心：挂载 + 扫描写离线源
files/etc/hotplug.d/block/20-usb-repo 运行中拔插触发（add 写源 / remove 清源）
files/etc/apk/repositories.d/customfeeds.list  第三方 dllkids 源
files/etc/apk/keys/dllkids-feed.pub.pem        第三方源验签公钥（ECDSA P-256）

Docs/reference-WRT_autocompile.md     外部参考库调研
Docs/upstream-migration-notes.md      迁官方主线备忘（板级配置快照与定制口径）
Tools/pack-repo.sh                    旧分层打包参考（workflow 已改为平铺 packages/）
usb-repo/check-repo.sh                旁路离线源体检（只读诊断）
```

## U 盘离线源

- `usb-repo-scan` 由开机 init（S96）和 hotplug 钩子共用：插盘 / 开机自动挂载 `/dev/sdX`，写 `/etc/apk/repositories.d/local-usb.list`，不覆盖线上源。
- 识别单层 `packages/`（`.apk` + `packages.adb` 同目录），兼容分层 `repo/{base,libs,luci,packages,kmods/<ver>}`。
- **源 URL 必须直接指向索引文件** `file://<挂载点>/packages/packages.adb`；只写到目录会让 apk 去找 `APKINDEX.tar.gz`，认不到 `packages.adb`。
- kmod 与固件同批产出，换固件后要重下；跨内核版本 vermagic 不匹配会 `invalid module format`。

## 第三方源（dllkids）

| 项 | 值 |
|---|---|
| 源清单 | `customfeeds.list` → `https://down.dllkids.xyz/openwrt-feed/25.12/aarch64_cortex-a53/packages.adb` |
| 公钥 | `dllkids-feed.pub.pem`（ECDSA P-256，预装，apk 据此验签） |
| SDK / 架构段 | `25.12` / `aarch64_cortex-a53`（本机 `DISTRIB_ARCH`） |

等价于官方 setup 脚本的静态落地版：源与公钥都进镜像，不依赖首启联网跑脚本，也不改线上 distfeeds；与 U 盘本地源并存互不覆盖。删 `customfeeds.list` 即回退官方源。

BTF **不预装**：官方脚本按 `uname -r` 装 `vmlinux-btf-<内核版本>`，版本强绑定容易错位，需要时再 `apk add vmlinux-btf`。

## 已知项与踩过的坑

- **apk 数据库锁**：`ERROR: Unable to lock database: Resource temporarily unavailable` 通常是另一个 apk 进程在跑（LuCI 软件包页刷新也占锁）。先 `ps w | grep "[a]pk"` 确认；确实卡死才 `kill` + `rm -f /lib/apk/db/lock`，正常情况等它跑完即可。
- **zip 包解包**：`PKG_UNPACK` 必须带文件路径（`unzip -o -q $(DL_DIR)/$(PKG_SOURCE) -d $(PKG_BUILD_DIR)`）；只写 `-d` 会让 unzip 无输入、报 Usage 退 10。
- **Go 包与 toolchain 行**：`daed-next` 上游 `go.mod` 只有 `module/go/toolchain` 三行、无第三方依赖，但 `toolchain go1.27.4` 会强制拉工具链；`Build/Prepare` 里 sed 掉这行，交给 OpenWrt 自带 golang 直编（代码用到 `crypto/pbkdf2`，工具链须 ≥1.24）。
- **本地包与 feed 同名**：`immortalwrt/luci` 自带 `luci-theme-argon`、`luci-app-openclash` 等，`feeds install -a` 会在 `package/feeds/luci/` 建同名链接；workflow 在拷入本地包前按包名清理，否则 duplicate package。
- **Makefile 打包**：recipe 里避免 shell `for` / `while` 循环变量（`$$f`），用逐文件显式 `INSTALL_BIN` / `CP`；历史上循环变量落空导致 rpcd 文件缺失。
- **内核槽硬阻断**：内核超 12M 槽实测失败即阻断发版，不自动裁功能。
- **持久 overlay**：无独立 `rootfs_data` 分区时 fstools 在 rootfs 尾部建 loop 镜像兜底，默认 f2fs，需要 `kmod-loop` + `kmod-fs-f2fs` + `f2fs-tools`；缺任一环 overlay 降级 tmpfs，装包重启即丢。
- **NoWiFi 空栈**：保留 `cfg80211` / `mac80211` 是为 LuCI 网络页的 iwinfo 链；不产生无线设备，`wpad-openssl` 剔除但保留 `hostapd-common`。
- **基线浮动**：跟随 immortalwrt master，内核大版本与包名可能变；`generic/config-6.*` 缺失或提供者不全时编译会显式报错退出。
