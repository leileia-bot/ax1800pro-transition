# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000 / IPQ6018 平台）的维护与刷机总入口仓库：集中负责 **双启动 U-Boot**、**过渡固件**、**GPT 分区模板与工具**；其余固件仓库只负责编译和发布固件资产。

双启动 U-Boot 支持 **复位键 + LED 恢复入口**（不读秒、不永久改 `BOOTCONFIG`）：按住复位键上电，蓝灯慢闪时松手 = 本次临时尝试槽 B 过渡固件（p17+p27）；继续按住到红灯常亮 = 无条件进入 Web failsafe；过渡固件卡死时同样按住到红灯常亮即可回到 U-Boot。

## 仓库分工

| 仓库 | 职责 |
| --- | --- |
| **ax1800pro-transition（本仓库）** | 构建双启动 U-Boot、过渡/维护固件、GPT 分区模板与 `fwgpt` 工具；统一维护刷机流程 |
| ax1800pro-iNextOS | 只构建 iNextOS 主线测试版固件资产（主线 Linux 6.18，内核 + rootfs + 模块） |
| ax1800pro-IMWrt | 只构建 IMWrt 固件（WiFi-YES / WiFi-NO）与同批 kmod |

**刷固件流程统一以本仓库为准**：其他仓库的 Release 只提供可刷写的固件文件，不再各自维护独立刷机步骤；iNextOS 主线测试版在过渡固件的「服务 → 固件安装器」中在线选择和刷写。

## 工作流与发布家族

| 工作流 | 文件 | 触发方式 | 发布家族 | 说明 |
| --- | --- | --- | --- | --- |
| `build-uboot` | `.github/workflows/build-uboot.yml` | 手动 / `uboot/**` 变更 | `uboot-ax1800pro-dualboot-*` | 构建双启动 U-Boot（含复位键 LED 恢复入口） |
| `build-gpt` | `.github/workflows/build-gpt.yml` | 手动 / `repartition/gpt/**`、`package/fwgpt/**` 变更 | `gpt-ax1800pro-*` | 校验 GPT 模板、编译 `fwgpt`、发布 GPT 模板与工具 |
| `build-transition` | `.github/workflows/build.yml` | **每月 1 日北京时间 08:00** / 手动 / 非忽略改动 | `transition-ax1800pro-*` | 只构建过渡固件；内嵌当前仓库的 GPT 模板与 `fwgpt` 源码 |

- 每次构建后按发布家族分别保留最新一条 Release/Tag（过渡固件、U-Boot、GPT 三个家族互不影响）。

## 统一刷机流程

适用于 **首次刷入、从原厂/旧布局切换、或更新双启动环境**。顺序固定为：

> **重要：U-Boot 与 GPT 必须成对使用，二者是一套的。**
> 当前 GPT 布局（p18 `rootfs`、p20 `rootfs_legacy`、p27 `rootfs_1` 1GiB 过渡固件、p28 3GiB、p29 自适应）必须搭配同批发布的双启动 U-Boot（按 p29 索引 28 适配 GPT）和过渡固件使用。不要混用旧版 U-Boot、旧 GPT 或其他项目的 GPT，否则 GPT 容量适配、分区名与启动槽位可能不一致，导致刷写失败或无法启动。更新 GPT 布局时必须同时重新构建并刷入 U-Boot；对应 Release 以本仓库最新 `gpt-ax1800pro-*` 与 `uboot-ax1800pro-dualboot-*` 为准。

> **1. 刷 GPT 分区 → 2. 更新双启动 U-Boot → 3. 刷入过渡固件 → 4. 在过渡固件中安装目标系统**

常规只升级过渡固件或目标系统时，不需要重复第 1、2 步。

### 刷前准备

1. **备份 p15 ART**：ART 含本机 WiFi 校准数据，刷机前务必先用现有系统或工具备份 p15。
2. **eMMC 容量无需手动匹配**：过渡固件里的 `fwinstaller` 和双启动 U-Boot 都会读取本机 eMMC 实际容量，自动调整 GPT p29 结束扇区；只需使用 `ax1800pro-transition` 的双启动布局 GPT 模板，不要上传旧布局或其他项目的 GPT。**U-Boot 与 GPT 必须成对：刷入新 GPT 后必须同步刷入配套的新版双启动 U-Boot。**
3. **准备文件**（全部来自 `ax1800pro-transition`）：
   - GPT 模板：`gpt-inextos-template.bin`（上传后由 U-Boot 或过渡固件安装器按本机容量自动生成主/备 GPT，不发布固定容量成品）。
   - U-Boot：`uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin`（Release Tag 为 `uboot-ax1800pro-dualboot-*`）。
   - 过渡固件：`transition-ax1800pro-factory.bin`（首次刷入）或 `transition-ax1800pro-sysupgrade.bin`（已有过渡固件升级）。
4. **网络与断电**：电脑网线接 LAN 口；刷写 GPT、U-Boot、过渡固件期间严禁断电或拔线。
5. 写入新 GPT 会改变 p27～p29 分区布局，p27/p28/p29 原有数据会失效；p18 保留给普通固件/IMWrt rootfs，内容不迁移。

### 第一步：先刷 GPT 分区

双启动 U-Boot 和过渡安装器都依赖新 GPT 的分区名（p18 `rootfs` 留给普通固件/IMWrt，p20 `rootfs_legacy`，p27 `rootfs_1` 放过渡固件，p16/p17 各扩容到 64MiB）。所以先写 GPT，再写 U-Boot 和过渡固件。

1. 设备断电后按住复位键上电，保持按住直到红灯常亮（约 4 秒），浏览器打开 `http://192.168.1.1` 的 **U-Boot Web failsafe**。若只是想临时进槽 B 过渡固件：按住复位键，蓝灯慢闪时松手即可（不影响 BOOTCONFIG）。
2. 进入 **固件升级**页面。U-Boot 会自动识别上传文件类型：GPT 文件识别为 **Partition Table (GPT)**，不会当作普通固件写入分区。
3. 选择 `gpt-inextos-template.bin`。U-Boot 会读取本机 eMMC 总扇区数，按容量重新计算 p29 结束扇区并修正保护性 MBR，支持 64G / 128G / 256G 自动适配，无需预先准备对应容量的文件。
4. 点击上传并等待页面显示刷写完成。U-Boot 会擦除并写入 **主 GPT（LBA 0–33）** 和 **盘尾备份 GPT（LBA N-33..N-1）**；不要在上传 GPT 后断电。
5. **不要直接重启回旧系统**：保持当前步骤，继续执行第二步更新 U-Boot。若设备当前 GPT 已是目标新布局且只想重刷主表，也仍需按第二步确认 U-Boot 与槽位一致。
6. 说明：U-Boot 上传 GPT 时已同时写入主、备 GPT，无需再手动补写盘尾备份；若之后在过渡固件里重新执行「刷入 GPT」，`fwinstaller` 也会再次按本机容量生成并写入主/备 GPT。

### 第二步：更新双启动 U-Boot

1. 仍在 `http://192.168.1.1` 的 U-Boot Web failsafe 页面，进入 **U-Boot 升级/固件升级**入口（具体按钮以当前 U-Boot 页面为准）。
2. 选择 `build-uboot` Release 的 `uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin` 上传并刷写。**修复版 U-Boot（`20261225-094322` 及之后）会同时更新 `0:APPSBL` 与 `0:APPSBL_1`；如果当前运行的还是旧版/原厂 U-Boot，第一次刷写只会写 `0:APPSBL`，重启进入新版后需要再刷一次同一个文件，才能把 `0:APPSBL_1` 也同步成修复版。**
3. 等待页面提示刷写成功；**严禁断电**。完成后重启设备，再次按住复位键到红灯常亮进入新 U-Boot Web failsafe。
4. 验证新 U-Boot：
   - 首页/固件页应出现重排版后的「U-Boot 双启动」卡片（槽 A/B 双选项卡 + 当前槽高亮），并显示当前启动槽和切换按钮；
   - 固件升级页出现刷写目标槽选择（槽 A / 槽 B），并显示槽用途说明（槽 A 给普通固件/IMWrt，槽 B 仅给过渡固件）；
   - 若看不到卡片，说明刷入的不是 `uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin`（Release `uboot-ax1800pro-dualboot-*`）或仍运行旧 U-Boot，重新确认文件后重刷。
   - **U-Boot 与 GPT 是一套的**：如果第一步刷入了新布局 GPT，这一步必须刷配套新版 U-Boot；旧 U-Boot 不认识新 p29 布局。
5. 此时按新 GPT 的槽位定义：**槽 A = `0:HLOS`（p16）+ `rootfs`（p18，普通固件/IMWrt）；槽 B = `0:HLOS_1`（p17）+ `rootfs_1`（p27，过渡固件）**。过渡固件放槽 B；iNextOS 使用槽 A 的 p16 内核，其内核命令行固定 `root=/dev/mmcblk0p29`，根文件系统始终是 p29。
   - **普通固件只用槽 A**：其他 OpenWrt/ImmortalWrt 固件请通过 U-Boot Web 刷到槽 A（写 p16+p18 并绑定 bootconfig=0）；槽 B 仅用于过渡固件，普通固件误选槽 B 会覆盖 p17+p27 过渡环境。

### 第三步：刷入过渡固件

#### 场景 A：首次刷入或从原厂/其他系统切换

1. 在新 U-Boot Web failsafe 的 **固件升级**页选择刷写目标槽为 **槽 B（p17）**。
2. 上传 `transition-ax1800pro-factory.bin`，等待刷写完成。U-Boot 会写入 p17 内核和 p27（`rootfs_1`）过渡 rootfs，并把 `bootconfig` 的 firmware 槽位设为槽 B（`rootfs=1`），下次启动从 p17 引导；若原 BOOTCONFIG 损坏或缺失，刷写时会自动重建默认条目并同步主/备分区。
3. 重启（或页面提示重启），设备应进入过渡固件。浏览器打开 `http://192.168.1.1`，默认用户 `root`、空密码。
4. 首次进入过渡固件后，确认系统正常运行、eMMC 分区表为双启动布局。U-Boot 已同时写入主/备 GPT；进入过渡固件后可再通过安装器核对或重刷 GPT，但不要使用旧版布局模板覆盖新 GPT。


#### 场景 B：已有过渡固件，仅升级过渡固件

1. 在过渡固件 Web 的 **系统 → 备份/升级**（或对应升级页面）上传 `transition-ax1800pro-sysupgrade.bin`，不要勾选保留配置（跨大版本建议干净升级）。
2. 升级会自动重启回到过渡固件；无需重刷 GPT 和 U-Boot。
3. 如果升级后 U-Boot 槽位仍指向槽 A/旧槽，进入 U-Boot Web failsafe 点击「下次从槽 B 启动」后重启（或确认过渡固件所在槽与目标槽一致）。

#### 场景 C：从过渡固件进入目标系统

过渡固件启动并联网后，进入 **服务 → 固件安装器**：

1. 若尚未写入/确认 GPT，先点击 **「1. 刷入 GPT（iNextOS / IMWrt 共用）」**，按实际 eMMC 容量生成并写入主/备 GPT；完成后手动重启回过渡固件。新装环境已完成第一步 GPT 时不要重复清空数据。
2. iNextOS：选择 **iNextOS 主线测试版**（卡片会显示 Git 当前固件名称与构建时间），可先点 **「预检」**，再点击刷入按钮。正式刷入前会自动预检；安装器会尝试把旧 p29 的 `/etc` 备份到 p28，再格式化 p28/p29，下载并校验 `leileia-bot/ax1800pro-iNextOS` Release（同时校验其 `install-to-emmc.sh` 为 p29 布局，旧 p28 布局 Release 会被拒绝），写入 p16 内核和 p29 rootfs，**保留 p17+p27 过渡固件和 p18**，最后自动执行 `fwgpt bootslot 0` 切回槽 A；完成后手动重启即进入 iNextOS，不需要再进 U-Boot 切槽。
3. IMWrt：选择 **WiFi-YES** 或 **WiFi-NO**，点击 **「2. 刷入此版本」**；见下一节「IMWrt 单独说明」。
4. 安装期间不要断电；页面底部会显示分步进度和实时日志。iNextOS 安装后手动重启；IMWrt 写入 p16+p18 后自动切换槽 A 并重启。

### 从 iNextOS 返回过渡固件（槽 B）

iNextOS 中没有过渡固件的 `fwgpt` 命令，但新构建的 iNextOS 已内置 `switch-bootslot-inextos.py`（路径 `/usr/local/sbin/switch-bootslot-inextos.py`），在 iNextOS SSH 中直接运行即可把主/备 BOOTCONFIG 的 `0:HLOS`、`rootfs`、`0:WIFIFW` 同步设回槽 B（不会自动重启）：

```sh
python3 /usr/local/sbin/switch-bootslot-inextos.py 1
sync
```

看到 `bootslot=1 written, matched=3` 后手动执行 `reboot`，即可回到槽 B（p17+p27）过渡固件；把参数改为 `0` 则切回槽 A（iNextOS）。旧镜像若还没有该脚本，可先从本仓库上传 `scripts/switch-bootslot-inextos.py` 到设备，或直接通过 U-Boot Web failsafe 切回槽 B。如果 iNextOS 无法启动，仍通过 U-Boot Web failsafe 切回槽 B。

### 刷机后检查

- 重启进入 iNextOS 后：确认 p29 根文件系统已自动扩容；p28 挂载到 `/downloads`；WiFi/网络接口正常。
- 重启进入 IMWrt 后：确认 p28 挂载为离线 kmod 源、p29 挂载为数据盘。
- 若无法启动：断电后按住复位键上电，继续按住到红灯常亮，进入 U-Boot Web failsafe，查看当前启动槽并切回槽 B 进入过渡固件重新安装；不要反复插拔电源。若过渡固件能启动但卡死，同样按住复位到红灯常亮即可回到 U-Boot（不会再次被送进槽 B）。

## IMWrt 单独说明

IMWrt 的刷写同样通过本仓库过渡固件的 **服务 → 固件安装器** 完成，但安装行为与 iNextOS 不同：

- 入口选择 **IMWrt WiFi-YES** 或 **IMWrt WiFi-NO**，安装器会自动取 `ax1800pro-IMWrt` 对应变体的最新时间戳 Release。
- 安装器先格式化 p28 和 p29，再下载 sysupgrade 与同批 `kmod-*.zip`，解压 kmod 到 `/mnt/mmcblk0p28/` 根目录（先清空旧 `packages/` 再解压，供开机后的 `file:///mnt/mmcblk0p28/packages/packages.adb` 本地离线源使用）。
- 安装器把该 sysupgrade 包解包，取出其中的 `kernel` 与 `root` 直接写入 p16 内核槽和 p18 rootfs 槽（不依赖 `sysupgrade` 的分区选择），写完后再用 `fwgpt bootslot 0` 把启动槽切回槽 A 并**自动重启**；p29 保持为空 ext4 数据盘，开机自动挂载到 `/mnt/mmcblk0p29`，p27 过渡固件保持不动。
- 变体差异、首次使用配置、kmod 离线源和构建细节见 [`ax1800pro-IMWrt`](https://github.com/leileia-bot/ax1800pro-IMWrt) 仓库 README。

## SSH 等价操作（过渡固件内）

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller dashboard                         # 主页只读状态数据（CPU/温度/内存/eMMC/分区/系统）
/usr/sbin/fwinstaller preflight inextos-mainline [tag]   # 安装前预检
/usr/sbin/fwinstaller gpt inextos
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start inextos-mainline [tag]
/usr/sbin/fwinstaller start imwrt-yes [tag]     # 或 imwrt-no；默认取最新时间戳 Release
/usr/sbin/fwinstaller start-local imwrt-yes /mnt/mmcblk0p28/upload/imwrt-yes [tag]
/usr/sbin/fwinstaller start-openwrt /mnt/mmcblk0p28/upload/sysupgrade.bin   # 也可直接传 factory.bin（FIT+squashfs）
/usr/sbin/fwinstaller start-kernel-only [tag]   # iNextOS 仅 p16 内核 + p29/lib/modules
/usr/sbin/fwinstaller start-kmod-only imwrt-yes [tag]
/usr/sbin/fwinstaller history | backups
/usr/sbin/fwinstaller restore-config inextos    # 恢复 p28 最新配置备份
/usr/sbin/fwinstaller set-mirror https://ghproxy.example/
# iNextOS：手动 reboot 进入目标系统；IMWrt：直接写入 p16+p18 后自动重启
```

## 双启动 U-Boot

- 源码补丁位于 `uboot/patches/0001-failsafe-dual-boot-slot.patch`、`uboot/patches/0002-reset-key-led-recovery.patch`，说明见 `uboot/README.md`；由 `.github/workflows/build-uboot.yml` 自动构建并发布 `uboot-ax1800pro-dualboot-*` Release，**无定时任务**。
- 复位键恢复入口：按住复位键上电，蓝灯慢闪时松手 = 本次临时尝试槽 B 过渡固件（`p17`+`p27`，只设内存变量 `boot_slot_override=1`，不写 `BOOTCONFIG`）；继续按住约 4 秒到红灯常亮 = 无条件进入 Web failsafe。槽 B 预检失败红灯快闪 3 次后自动进 Web failsafe；过渡固件卡死时按住复位到红灯常亮即可回 U-Boot。
- Web failsafe 空闲红灯常亮，上传/处理中蓝灯常亮，成功绿灯常亮，失败红灯常亮；9008 / `failsafe` 环境变量兜底保留。
- Web failsafe 固件刷写页新增刷写目标槽（槽 A `0:HLOS`+`rootfs`，槽 B `0:HLOS_1`+`rootfs_1`）以及启动槽切换按钮；`/bootslot` 接口读写 `bootconfig`。
- Web failsafe 界面已重排版：顶部状态栏 + 深色侧栏，系统信息页为双卡仪表盘 + 双启动卡片 + 分区通栏，固件/ART 等上传页为 8/4 工作台布局，移动端自动单列；「U-Boot 双启动」卡片提供槽 A/B 双选项卡、当前槽高亮与刷写目标选择。
- Web failsafe 上传 GPT 时自动按本机 eMMC 容量调整 p29 结束扇区、修正保护性 MBR，并同时写入主 GPT（LBA0–33）和盘尾备份 GPT（N-33..N-1），兼容 64G / 128G / 256G。
- 槽 B 配合 GPT：p18 命名 `rootfs` 留给普通固件/IMWrt，p20 命名 `rootfs_legacy`，p27 命名 `rootfs_1` 放 1GiB 过渡固件，p16/p17 各扩容至 64MiB。
- 过渡安装器安装 iNextOS 时只写 p16+p29、保留 p17/p18/p27，完成后用 `fwgpt bootslot 0` 自动切回槽 A；因此从 p17 过渡固件安装完 iNextOS 重启即进入 p16，无需再次进 U-Boot 切槽。

## 过渡固件说明

- 基于 OpenWrt `openwrt-25.12` 最新 6.12 内核与亚瑟 DTS，保留 BTF/eBPF/KPROBES。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite。
- 内置 **服务 → 固件安装器**：使用本地 `fwgpt` 按 `/sys/class/block/mmcblk0/size` 动态生成主/备份 GPT，并提供 `curl`、`xz`、`unzip`、`e2fsprogs`、`kmod-fs-ext4` 等工具链。
- 安装 iNextOS / IMWrt 前会先尝试备份旧配置并格式化 p28、p29；普通 OpenWrt / factory.bin 保留 p28 数据，p29 已有文件系统时保留、无文件系统时准备为 ext4；p27 为过渡固件保留区，p18 留给普通固件/IMWrt；支持 iNextOS 主线测试版、IMWrt WiFi-YES / WiFi-NO。
- 过渡固件启动后由 `S99p29-automount` 检查 p29：已有有效文件系统则自动挂载到 `/mnt/mmcblk0p29`，仍为 raw 时跳过并记录日志，不自动格式化。
- 内置自研 **Bootdeck** 恢复主题（`package/luci-theme-bootdeck`，不依赖上游主题包，也不集成 Vantage）：深色 bootloader 控制台外观，桌面左侧固定导航采用卡片式布局——「主页」卡片位于「固件安装器」卡片（显示实时槽位与空闲/执行状态）上方，状态/系统/服务/网络四项折叠菜单收进统一导航卡片（首次进入默认全部折叠，只记忆手动展开过的分类），底部「退出」为独立卡片；固定底部「安装系统 / 重启设备」，移动端抽屉菜单 + 底部快捷栏（主页 / 安装系统 / 网络 / 重启），顶栏通过轻量 `fwinstaller quick-status` 实时显示当前启动槽（兼容 PARTUUID 根设备），独立登录页，支持深色 / 浅色 / 跟随系统切换；LuCI 轮询「刷新中」提示固定显示在顶栏下方，不再遮挡右上角主题/退出按钮；页面加载占位文案改为「正在读取页面内容… / 正在读取固件安装器…」，侧栏槽位读取失败时显示「槽位状态读取失败」而不是永久「读取启动槽…」；LuCI 内置「重启」保持原位置（系统 → 重启），不挪到服务。
- `build-transition` 每月 1 日北京时间 08:00 自动解析最新 OpenWrt `openwrt-25.12`、6.12 内核，并通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`；Bootdeck 主题随仓库本地构建，不再从上游覆盖；版本信息写入 `build-versions.txt` 和 Release 说明。
- 过渡固件 Release 产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro.manifest`、`build-versions.txt`、`openwrt-commit.txt` 及 `sha256sums.txt`（构建配置未启用 initramfs，不发布 initramfs.itb）。GPT 模板/布局说明与 `fwgpt` 工具由 `build-gpt` 单独发布。

## GPT 分区工作流

- `.github/workflows/build-gpt.yml` 单独构建 GPT 模板与 `fwgpt` 工具，触发条件为手动 `workflow_dispatch` 或 `repartition/gpt/**`、`package/fwgpt/**`、校验脚本变更；**没有定时任务，不参与每月 1 日自动构建**。
- 产物发布在 `gpt-ax1800pro-*` Release：GPT 模板 `gpt-inextos-template.bin`、布局说明 `gpt-layout.txt`、`fwgpt`（Linux x86_64 测试/生成用）、`fwgpt.c`、`gpt-validate.txt`、`build-info.txt`、`sha256sums.txt`；不再发布带 64G/128G/256G 固定容量文件名的成品。
- 工作流内本地校验：在 64G/128G/256G 测试扇区数上运行 `fwgpt adjust`，校验主/备份 GPT 头部 CRC、条目 CRC、p1–p28 不变及 p29 结束边界；并运行 `bootslot` 回归测试。
- 实际设备上由过渡固件安装器调用 `fwgpt adjust`，或由双启动 U-Boot 的 failsafe 在上传 GPT 时按真实 eMMC 容量生成并写入主/备 GPT，不依赖固定容量的 GPT 二进制。

## Bootdeck 恢复控制台与启动槽控制

- **主页（`admin/home`）**：Bootdeck 新增系统主页，直接集成在 `luci-app-fwinstaller` 中，无额外插件依赖（`e2fsprogs + blkid + kmod-fs-ext4` 已随安装器打包）。数据来自只读的 `fwinstaller dashboard`（不联网、不写分区）：显示当前启动槽/GPT/运行时间、CPU 型号/核心/负载/调频/温度、内存与根文件系统占用、eMMC Life Time/Pre-EOL/dmesg 报错与容量、eMMC 启动槽与工作区（槽 A 在上且为可变启动槽：普通固件 p16 + p18、p18 为数据盘，或 iNextOS p16 + p29、p29 为数据盘，随当前系统动态显示对应数据盘；槽 B 过渡固件、p28 下载工作区），以及 p1–p29 完整分区表（名称、容量、文件系统、挂载与占用）；页面每 10 秒自动刷新，也可手动刷新。

> 「固件安装器」的 iNextOS 系列只保留 **iNextOS 主线测试版**（`leileia-bot/ax1800pro-iNextOS`），使用 p28/p29 布局，只写 p16+p29 并保留槽 B（p27 过渡固件）。

安装器页面采用 Bootdeck 三段式 deck，像“第二个 U-Boot”一样按任务分页：

- **顶部状态总览**：显示当前启动槽、GPT 布局、过渡内核版本、eMMC 寿命/Pre-EOL/dmesg 报错，以及槽 A / 槽 B 校验状态；GPT 未初始化时顶部提示栏直接提供「刷入兼容 GPT」，已就绪时折叠为「重写兼容 GPT」。
- **系统安装**：iNextOS 主线测试版、IMWrt WiFi-YES / WiFi-NO（并排双变体）、普通 OpenWrt / ImmortalWrt 卡片；每张卡片直接显示 Git 当前最新固件名称与构建时间（从最新 Release 标签解析）并保留「预检」「刷入此版本 / 刷入槽 A 并重启」；因每个发布家族只保留最新一版固件，不再提供版本标签输入框与本地目录离线安装，iNextOS / IMWrt 均从 GitHub 最新 Release 拉取安装（顶部「刷新 Git 信息」用于刷新标签缓存）；iNextOS 卡片保留仅更新内核 + 模块的局部升级，IMWrt 不再提供单独的 kmod 局部升级入口。普通 OpenWrt / ImmortalWrt 卡片支持浏览器直接上传本地固件，或填写 http/https 网址由路由器下载固件后写入槽 A（支持 `sysupgrade` tar 与 `factory.bin`）。系统 → 备份与更新页面的标准「更新固件」入口已禁用并替换为提示：更新过渡固件请在 U-Boot 内更新，更新普通固件请在固件安装器内更新。
- **启动与槽位**：槽 A、槽 B 各一张独立卡片，显示引导内核/rootfs/数据盘事实、当前槽高亮与校验徽章；「切到 A/B 并重启」写入主/备 BOOTCONFIG 的 `0:HLOS`、`rootfs`、`0:WIFIFW` 槽位后立即重启；「设为默认启动槽」只固定配置不重启；底部另有「立即重启设备」不修改 BOOTCONFIG。安装任务运行期间上述按钮自动禁用，后端也会拒绝执行，避免和刷写流程冲突。
- **维护与日志**：执行进度卡片（逐任务百分比、已下载/总量、速度、ETA、耗时、原始日志折叠保留）、配置备份与安装历史、下载镜像前缀设置。
- **底部任务 Dock**：在「系统安装」或「启动与槽位」页执行任务时悬浮显示进度与状态，可一键跳到「维护与日志」详情；所有危险操作使用主题内确认弹窗而非浏览器原生 confirm。


## 固件安装器 1.4.1 增强

- **安装前一键预检**：每个版本卡片新增「预检」，正式刷入前也会自动预检；检查过渡固件启动环境、GPT 布局、p16/p18/p29 容量、Release 资源可达性、iNextOS `install-to-emmc.sh` 的 p29 布局与 eMMC 健康，不通过会阻止安装。
- **Git 最新固件信息**：iNextOS / IMWrt 卡片读取本地缓存的 Release 标签并显示当前固件名称与构建时间（如 `ax1800pro-iNextOS-20261225-054321 · 2026-12-25 05:43:21`）；缓存为空时后台自动刷新，顶部「刷新 Git 信息」可手动重新拉取。拉取过程异步执行不阻塞页面轮询，直连与镜像全部失败时卡片明确显示「拉取超时（无法连接 GitHub）」。
- **安装来源**：iNextOS 与 IMWrt 只支持从 GitHub 最新 Release 拉取安装，已移除本地目录离线安装与历史版本标签输入；普通 OpenWrt / ImmortalWrt 卡片提供「上传本地固件」与「从网址下载固件」两种方式：上传通过 LuCI `cgi-upload` 写到 `/mnt/mmcblk0p28/upload/openwrt-upload.bin`，网址则由后台 `start-openwrt-url` 下载到 p28/upload/（GitHub 地址同样支持镜像回退）后直接刷入槽 A。
- **普通 OpenWrt / ImmortalWrt 固件**：「普通 OpenWrt / ImmortalWrt（写入槽 A）」卡片支持两种设备本地固件：标准 sysupgrade tar（含 kernel/root）和 QCA factory.bin（FIT 内核 + squashfs rootfs，例如 VIKINGYFY/ImmortalWrt 构建，自动定位 squashfs 偏移）。安装器拆分写入 p16 内核 + p18 rootfs，保留 p17/p27 过渡固件与 p28 数据；p29 若无文件系统会先格式化为 ext4 数据盘（已有文件系统保留），供目标系统首次启动后自动挂载到 `/mnt/mmcblk0p29`，完成后切槽 A 并重启。
- **切槽前校验**：`set-slot` / `boot` 写入 BOOTCONFIG 前检查目标槽内核 FIT/uImage 魔数与 rootfs ext4/squashfs 标识；槽 A 接受 p18 或 p29 rootfs，校验不通过直接拒绝并禁用对应按钮。
- **启动失败回退说明**：U-Boot Web 的槽位切换与过渡安装器的切槽校验可用于失败时快速回退槽 B；**自动 bootcount/upgrade flag 回退未启用**（需要目标系统启动成功回报机制，避免正常重启被误判回退），继续保留 p27 过渡固件作为安全兜底。
- **配置备份与恢复**：安装 iNextOS 前尝试只读备份旧 p29 `/etc` 到 `p28/fwinstaller-backup/inextos-etc-*.tar.gz`；安装 IMWrt 前尝试从 p22/p18 备份旧 `/etc/config` 到 `imwrt-config-*.tar.gz`。页面提供「恢复 iNextOS 配置 / 恢复 IMWrt 配置」（使用最新一份对应备份；IMWrt 恢复依赖可写的 p22/p29 配置分区）。
- **安装历史与日志**：每次安装成功/失败追加到 `p28/fwinstaller-history.log`，页面可查看最近 30 条、刷新备份列表并导出当前原始日志；任务运行中持续写入 `/tmp/fwinstaller.log`。
- **下载增强**：GitHub 访问按「自定义镜像前缀（`/etc/fwinstaller.conf` 的 `GITHUB_MIRROR`，页面可保存/清空）→ 上次可用路径 → 直连 GitHub → 内置公共镜像」顺序探测并自动回退，标签拉取和固件下载记住最近可用路径；curl 使用 `--retry 2`、`-C -` 断点续传（失败保留 `.part`），任务卡片显示下载字节、速度与预计剩余时间（ETA），连接或下载超时明确标注。
- **局部升级**：iNextOS「仅更新内核 + 模块」先从 `sha256sums.txt` 解析模块包名并下载 kernel/模块包、覆盖 p16 与 p29 的 `lib/modules/`（保留 `/etc` 与其他 rootfs 文件）并切回槽 A；IMWrt「仅更新 kmod」只重刷 p28/packages，不改系统分区、不重启。
- **eMMC 健康检查**：状态栏与预检输出 eMMC `life_time` / `pre_eol_info` 及 dmesg 中 mmc/IO 报错计数。
- 不提供“一键连续 GPT→重启→目标固件”自动链；每步仍由用户确认并手动重启。
