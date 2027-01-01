# 修改与维护记录

本文件集中记录 `ax1800pro-transition` 的界面增强、固件安装器功能改动与维护记录；当前刷机流程与使用说明见 [README.md](README.md)。

## WiFi 默认值对齐 iNextOS 官方

- **统一无线默认落参**：5G CN 信道 157 HE80、2.4G CN 信道 6 HE20，WPA2-PSK 密码 `12345678`；同步 README、构建门禁与发布说明。

## 文案同步：fnOS 收敛为 wan 单网口轻 NAS

- **同步 fnOS 实际网络口径**：fnOS 只开放 `wan` 单网口用于网络配置，首次启动由上级路由器 DHCP 分配 IPv4/IPv6；`lan1/lan2/lan3` 与 `eth0` 仅在 fnOS 原生网络设置页显示物理接口状态，不参与网口设置。
- **更新卡片与确认弹窗**：移除“单 LAN 桥接 / br-lan1 / lan1-lan3+wan 四口桥接 / 任意口上联”等旧描述，保留无 WiFi AP、无 NAT、无 DHCP、不再固定 192.168.1.1 的说明。
- **构建门禁**：禁止 old LAN bridge 文案回退，并要求卡片/弹窗包含“只开放 wan 单网口”和“主路由 DHCP 客户端列表”。

## 固件安装器文案更新：fnOS 收敛为单 LAN 桥接轻 NAS

- **更新 fnOS 卡片与刷写确认弹窗**：去掉“默认启用 5G/2.4G WiFi AP / SSID AX1800Pro-fnOS / 管理页 192.168.1.1:8099 / admin·fnoswifi”旧说明，改为单 LAN 桥接 DHCP 客户端轻 NAS（`lan1/lan2/lan3/wan` 全部桥接 `br-lan1`，任意口上联，无 WiFi AP、无 NAT、无 DHCP 服务，不再固定 `192.168.1.1`，在主路由 DHCP 客户端列表查看 fnOS IP）。
- **README 同步**：fnOS 安装说明与刷机后检查改为无 WiFi / 单 LAN 客户端描述，并移除默认 WiFi 差异说明中的 fnOS。
- **构建门禁**：禁止旧 fnOS WiFi/固定管理地址文案回退，并要求卡片/弹窗包含“单 LAN 桥接 DHCP 客户端”与“主路由 DHCP 客户端列表”。

## 过渡固件内核回退：OpenWrt 25.12 / Linux 6.12.122

- **原因**：过渡固件作为恢复与安装入口，优先选择稳定分支；OpenWrt `main` 的 6.18.68 快照内核继续保留为实验方向，不作为唯一过渡版本。
- **改动**：`OPENWRT_BRANCH` 切回 `openwrt-25.12`、`KERNEL_SERIES` 改为 `6.12`；恢复 `patches/25.12/` 亚瑟 DTS/网络/caldata 与 bridge pending 补丁；`apply-kernel-config.py` 与 CI 校验改回 `config-6.12`；内核版本跟随 25.12 分支当前 **6.12.122**。

## 过渡固件构建修复：内核跟随 OpenWrt 快照固定小版本

- **修复 toolchain/kernel-headers `.prepared` 失败**：此前 workflow 每次把 OpenWrt `main` 快照的 6.18.68 强行覆盖为 kernel.org 最新 6.18.71，导致 `target/linux/generic/backport-6.18` 中 11 个补丁无法应用到 6.18.71（`booke_wdt`、`orion_wdt`、`u-boot-env`、`xhci` 等上下文已变化），`Host/Prepare` 阶段直接失败。
- **修复方式**：不再下载/覆盖上游 `target/linux/generic/kernel-6.18`，直接读取并使用当前 OpenWrt 快照自带且补丁已适配的 6.18.x 小版本（本次为 6.18.68）；保留 BTF/eBPF 配置与强制 SHA256 下载校验。已在本地用 6.18.68 源码验证 generic backport/pending/hack 与 qualcommax 补丁全部应用成功，6.18.71 则复现 11 个 backport 补丁失败。


## 固件安装器 1.4.4：四仓库一致性核查与说明修正

- **主页识别 fnOS 与 p30 分区**：`fwinstaller dashboard` 新增 fnOS 系统识别（p29 rootfs + p16 内核），槽 A 说明改为 p29 系统 rootfs + p30 `/vol1` 存储并列出 p30 数据行；分区表循环从 p1–p29 扩展到 p1–p30，p29 角色按兼容/fnOS 布局动态显示；Bootdeck 主页高亮与说明同步补上 p30 和 iNextOS/fnOS 根文件系统。
- **GPT 写入前卸载 p30**：`fwinstaller gpt` 重写 GPT 前除 p28/p29 外也尝试卸载 p30，避免 fnOS 布局下 p30 被占用导致写入失败；槽 A/B 卡片数据容量随状态刷新更新。
- **安装文案与实际顺序对齐**：iNextOS/fnOS/IMWrt/普通 OpenWrt 的卡片与确认弹窗统一改为实际顺序——先格式化 p28 并挂载，再备份旧配置到 p28，再格式化 p29（fnOS 还格式化 p30）；明确普通 OpenWrt 的 p29 由用户手动挂载，IMWrt 由目标系统首次启动自动挂载；fnOS 确认弹窗与卡片补上 p30 格式化与 `/vol1` 存储说明。
- **说明更贴切**：用户可见的“fnOS 半成品”统一改为“fnOS 主线测试版”，并去掉名称后缀“（实验性）”；fnOS 卡片徽标由“实验性”改为与 iNextOS 一致的“主线测试”；README、`uboot/README.md` 与 Release 说明补全 fnOS 相关布局、GPT/U-Boot 适配边界、默认 WiFi 与旧 Release 默认值差异提示；场景 B 更正为在 U-Boot Web failsafe 槽 B 更新过渡固件（Web 内标准升级入口已被 Bootdeck 禁用），并移除过时的“sysupgrade.bin 用于内部升级”说明。
- **进度时间显示**：执行进度卡片的下载任务去掉“预计剩余（ETA）”，改为显示当前任务已用时；右上角运行中只保留百分比，避免重复。
- **构建门禁**：增加 fnOS 系统识别、p30 展示、无“半成品”旧称谓、fnOS p30 格式化/槽位文案检查。
## Bootdeck 主题与界面记录

内置自研 **Bootdeck** 恢复主题（`package/luci-theme-bootdeck`，不依赖上游主题包，也不集成 Vantage）：深色 bootloader 控制台外观，桌面左侧固定导航采用卡片式布局——「主页」卡片位于「固件安装器」卡片（显示实时槽位与空闲/执行状态）上方，状态/系统/服务/网络四项折叠菜单收进统一导航卡片（首次进入默认全部折叠，只记忆手动展开过的分类），底部「退出」为独立卡片；固定底部「安装系统 / 重启设备」，移动端抽屉菜单 + 底部快捷栏（主页 / 安装系统 / 网络 / 重启），顶栏通过轻量 `fwinstaller quick-status` 实时显示当前启动槽（兼容 PARTUUID 根设备），独立登录页，支持深色 / 浅色 / 跟随系统切换；LuCI 轮询「刷新中」提示固定显示在顶栏下方，不再遮挡右上角主题/退出按钮；页面加载占位文案改为「正在读取页面内容… / 正在读取固件安装器…」，侧栏槽位读取失败时显示「槽位状态读取失败」而不是永久「读取启动槽…」；LuCI 内置「重启」保持原位置（系统 → 重启），不挪到服务。

## Bootdeck 恢复控制台与启动槽控制

- **主页（`admin/home`）**：Bootdeck 新增系统主页，直接集成在 `luci-app-fwinstaller` 中，无额外插件依赖（`e2fsprogs + blkid + kmod-fs-ext4` 已随安装器打包）。数据来自只读的 `fwinstaller dashboard`（不联网、不写分区）：显示当前启动槽/GPT/运行时间、CPU 型号/核心/负载/调频/温度、内存与根文件系统占用、eMMC Life Time/Pre-EOL/dmesg 报错与容量、eMMC 启动槽与工作区（槽 A 在上且为可变启动槽：普通固件/IMWrt p16 + p18（p18 为 rootfs 或数据盘）、iNextOS p16 + p29（p29 系统 rootfs、p28 下载分区）或 fnOS p16 + p29（p29 系统 rootfs、p30 `/vol1` 存储），随当前系统动态显示对应数据盘与存储行；槽 B 过渡固件、p28 下载工作区），以及 p1–p30 完整分区表（p30 存在时为 fnOS `/vol1` 存储；名称、容量、文件系统、挂载与占用）；页面每 10 秒自动刷新，也可手动刷新。

> 「固件安装器」的 iNextOS 系列只保留 **iNextOS 主线测试版**（`leileia-bot/ax1800pro-iNextOS`），使用 p28/p29 布局，只写 p16+p29 并保留槽 B（p27 过渡固件）。

安装器页面采用 Bootdeck 三段式 deck，像“第二个 U-Boot”一样按任务分页：

- **顶部状态总览**：显示当前启动槽、GPT 布局、过渡内核版本、eMMC 寿命/Pre-EOL/dmesg 报错，以及槽 A / 槽 B 校验状态；GPT 未初始化时顶部提示栏直接提供「刷入兼容 GPT」，已就绪时折叠为「重写兼容 GPT」。
- **系统安装**：iNextOS 主线测试版、fnOS 主线测试版（半成品）、IMWrt WiFi-YES / WiFi-NO（并排双变体）、普通 OpenWrt / ImmortalWrt 卡片；每张卡片直接显示 Git 当前最新固件名称与构建时间（从最新 Release 标签解析）并保留「预检」「刷入此版本 / 刷入槽 A 并重启」；因每个发布家族只保留最新一版固件，不再提供版本标签输入框与本地目录离线安装，iNextOS / fnOS / IMWrt 均从 GitHub 最新 Release 拉取安装（顶部「刷新 Git 信息」用于刷新标签缓存）；iNextOS 卡片保留仅更新内核 + 模块的局部升级，IMWrt 不再提供单独的 kmod 局部升级入口。普通 OpenWrt / ImmortalWrt 卡片支持浏览器直接上传本地固件，或填写 http/https 网址由路由器下载固件后写入槽 A（支持 `sysupgrade` tar 与 `factory.bin`）。系统 → 备份与更新页面的标准「更新固件」入口已禁用并替换为提示：更新过渡固件请在 U-Boot 内更新，更新普通固件请在固件安装器内更新。
- **启动与槽位**：槽 A、槽 B 各一张独立卡片，显示引导内核/rootfs/数据盘事实、当前槽高亮与校验徽章；「切到 A/B 并重启」写入主/备 BOOTCONFIG 的 `0:HLOS`、`rootfs`、`0:WIFIFW` 槽位后立即重启；「设为默认启动槽」只固定配置不重启；底部另有「立即重启设备」不修改 BOOTCONFIG。安装任务运行期间上述按钮自动禁用，后端也会拒绝执行，避免和刷写流程冲突。
- **维护与日志**：执行进度卡片（逐任务百分比、已下载/总量、速度、ETA、耗时、原始日志折叠保留）、配置备份与安装历史；下载固定使用 GitHub 直连，不提供镜像前缀设置。
- **底部任务 Dock**：在「系统安装」或「启动与槽位」页执行任务时悬浮显示进度与状态，可一键跳到「维护与日志」详情；所有危险操作使用主题内确认弹窗而非浏览器原生 confirm。


## 固件安装器 1.4.3：写 GPT 后强制从槽 B 启动

- **GPT 写入完成后的启动槽保护**：兼容 GPT / fnOS 专用 GPT 写完主/备 GPT 后，自动执行 `fwgpt bootslot 1` 同步写入主/备 BOOTCONFIG，把 `0:HLOS`、`rootfs`、`0:WIFIFW` 全部设为槽 B；避免此前通过复位键临时从槽 B 启动但 BOOTCONFIG 仍指向槽 A 时，写 GPT 后重启误入槽 A 回不到过渡固件。
- **界面提示与构建门禁**：GPT 完成弹窗明确提示已强制设为槽 B；构建 workflow 增加 `fwgpt bootslot 1` 与前端提示文案检查。
- **更新 fnOS 安装确认弹窗/卡片文案**：移除过时的“首版未启用 fnOS WiFi AP”，改为说明默认启用 5G/2.4G WiFi AP（SSID `AX1800Pro-fnOS`，管理页 `http://192.168.1.1:8099`，默认登录 `admin / fnoswifi`），并加构建门禁防止旧文案回退。
- **修复 fnOS GPT 后无法启动安装**：`fwinstaller start` 原来无条件要求当前 GPT 为兼容布局，导致写入 fnOS 专用 GPT 并重启后，点 fnOS「刷入此版本」被错误拦截为“当前 GPT 不是兼容布局”；改为按目标校验布局——fnOS 目标要求 fnOS 专用布局，iNextOS/IMWrt 目标要求兼容布局，`start-local` 同步修正。

## 固件安装器 1.4.2：新增 fnOS（半成品）

- **系统安装新增 fnOS 主线测试版（半成品）卡片**：与 iNextOS 相同走 p28/p29 与 p16+p29 布局（只写 p16 内核 + p29 rootfs，保留 p18 与 p17+p27 过渡固件，完成后切回槽 A 并手动重启），来源固定为 `leileia-bot/ax1800pro-fnos` 最新 Release。
- **Release 标签解析**：fnOS Release 目前标记为 prerelease，GitHub `/releases/latest` 不可用；安装器改为从 `releases.atom` 解析最新 `fnos-ax1800pro-YYYYMMDD-HHMMSS` 标签并缓存，预检、刷写与 Git 当前固件显示均使用该标签。
- **配置备份/恢复与识别**：安装前备份旧 p29 `/etc` 到 `p28/fwinstaller-backup/fnos-etc-*.tar.gz`，维护页新增「恢复 fnOS 配置」；主页探测 p29 时通过 `/usr/trim` 识别 fnOS，避免因 Debian 12 基础被误判为 iNextOS。
- **页面与提示**：fnOS 卡片标注「半成品」并说明实验性、未启用 WiFi AP、默认 SSH root/root；刷写确认框和顶部提示同步明确半成品风险。

## 固件安装器 1.4.1 增强

- **安装前一键预检**：每个版本卡片新增「预检」，正式刷入前也会自动预检；检查过渡固件启动环境、GPT 布局、p16/p18/p29 容量、Release 资源可达性、iNextOS `install-to-emmc.sh` 的 p29 布局与 eMMC 健康，不通过会阻止安装。
- **Git 最新固件信息**：iNextOS / IMWrt 卡片读取本地缓存的 Release 标签并显示当前固件名称与构建时间（如 `ax1800pro-iNextOS-20261225-054321 · 2026-12-25 05:43:21`）；缓存为空时后台自动刷新，顶部「刷新 Git 信息」可手动重新拉取。拉取过程异步执行不阻塞页面轮询，GitHub 直连失败时卡片明确显示「拉取超时（无法连接 GitHub）」。
- **安装来源**：iNextOS 与 IMWrt 只支持从 GitHub 最新 Release 拉取安装，已移除本地目录离线安装与历史版本标签输入；普通 OpenWrt / ImmortalWrt 卡片提供「上传本地固件」与「从网址下载固件」两种方式：上传通过 LuCI `cgi-upload` 写到 `/mnt/mmcblk0p28/upload/openwrt-upload.bin`，网址则由后台 `start-openwrt-url` 下载到 p28/upload/后直接刷入槽 A。
- **普通 OpenWrt / ImmortalWrt 固件**：「普通 OpenWrt / ImmortalWrt（写入槽 A）」卡片支持两种设备本地固件：标准 sysupgrade tar（含 kernel/root）和 QCA factory.bin（FIT 内核 + squashfs rootfs，例如 VIKINGYFY/ImmortalWrt 构建，自动定位 squashfs 偏移）。安装器拆分写入 p16 内核 + p18 rootfs，保留 p17/p27 过渡固件与 p28 数据；p29 若无文件系统会先格式化为 ext4 数据盘（已有文件系统保留），供目标系统首次启动后自动挂载到 `/mnt/mmcblk0p29`，完成后切槽 A 并重启。
- **切槽前校验**：`set-slot` / `boot` 写入 BOOTCONFIG 前检查目标槽内核 FIT/uImage 魔数与 rootfs ext4/squashfs 标识；槽 A 接受 p18 或 p29 rootfs，校验不通过直接拒绝并禁用对应按钮。
- **启动失败回退说明**：U-Boot Web 的槽位切换与过渡安装器的切槽校验可用于失败时快速回退槽 B；**自动 bootcount/upgrade flag 回退未启用**（需要目标系统启动成功回报机制，避免正常重启被误判回退），继续保留 p27 过渡固件作为安全兜底。
- **配置备份与恢复**：安装 iNextOS 前尝试只读备份旧 p29 `/etc` 到 `p28/fwinstaller-backup/inextos-etc-*.tar.gz`；安装 IMWrt 前尝试从 p22/p18 备份旧 `/etc/config` 到 `imwrt-config-*.tar.gz`。页面提供「恢复 iNextOS 配置 / 恢复 IMWrt 配置」（使用最新一份对应备份；IMWrt 恢复依赖可写的 p22/p29 配置分区）。
- **安装历史与日志**：每次安装成功/失败追加到 `p28/fwinstaller-history.log`，页面可查看最近 30 条、刷新备份列表并导出当前原始日志；任务运行中持续写入 `/tmp/fwinstaller.log`。
- **下载增强**：GitHub 标签拉取与固件下载固定使用 GitHub 直连，不使用自定义镜像前缀，也不自动回退到公共镜像；curl 使用 `--retry 2`、`-C -` 断点续传（失败保留 `.part`），任务卡片显示下载字节、速度与预计剩余时间（ETA），连接或下载超时明确标注。
- **局部升级**：iNextOS「仅更新内核 + 模块」先从 `sha256sums.txt` 解析模块包名并下载 kernel/模块包、覆盖 p16 与 p29 的 `lib/modules/`（保留 `/etc` 与其他 rootfs 文件）并切回槽 A；IMWrt「仅更新 kmod」只重刷 p28/packages，不改系统分区、不重启。
- **eMMC 健康检查**：状态栏与预检输出 eMMC `life_time` / `pre_eol_info` 及 dmesg 中 mmc/IO 报错计数。
- 不提供“一键连续 GPT→重启→目标固件”自动链；每步仍由用户确认并手动重启。

- **Bootdeck 外观/状态页修复**：状态页内存/存储进度条补回可见数值（读取 `title` 显示在条下方）；浅色模式下侧边栏、导航卡片与底部操作跟随浅色主题，不再保留深色 rail。

- **内核切换为 6.18.x 动态跟随**：过渡固件切到 OpenWrt `main` 快照 6.18 内核（上游已内置 `jdcloud_re-ss-01` DTS/网络/caldata），仅保留 p16 12MiB 内核槽 + p18 factory 布局补丁；每次构建用 `scripts/resolve-kernel-version.py` 从 kernel.org 解析最新 6.18.x longterm（当前 6.18.71）并校验 sha256，不再固定小版本。`apply-kernel-config.py` 改写入 `config-6.18`。

- **固件安装器 fnOS GPT 卡片与完成后重启弹窗**：GPT 布局区拆为「兼容 GPT」与「fnOS 专用 GPT」两张卡片；有兼容布局时可一键写 fnOS GPT（p29 10 GiB 系统 + p30 剩余存储），切到 fnOS 布局后仅启用 fnOS 安装/配置恢复，兼容 GPT 卡片可切回。GPT 写入任务结束后弹窗提示重启并可直接点「立即重启」；状态读取补充 `p30_gib`。

- **GPT 统一收口到过渡固件**：`repartition/gpt/fnos/gpt.bin` 与兼容模板一起由本仓库 `build-gpt` 发布（`gpt-fnos-template.bin` / `gpt-fnos-layout.txt`），并内置于过渡固件的 `luci-app-fwinstaller`；统一 `fwgpt` 自动识别兼容（p29 自适应）与 fnOS（p29 固定 10 GiB + p30 自适应）模板。`fwinstaller gpt fnos` 改用内置模板与 `/usr/sbin/fwgpt`，不再从 fnOS Release 下载模板/`fwgpt-fnos`；`verify-gpt.py` 同时校验两种布局。
- **统一 WiFi 默认值**：过渡固件首次启动默认无线落参为 5G CN 信道 36 HE80、2.4G CN 信道 1 HE20，AP 接口统一 WPA2-PSK 密码 `12345678`。
