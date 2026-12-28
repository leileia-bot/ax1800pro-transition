# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01，IPQ6000 / IPQ6018 平台）的维护与刷机总入口仓库：集中负责 **双启动 U-Boot**、**过渡固件**、**GPT 分区模板与工具**；其余固件仓库只负责编译和发布固件资产。

详细界面改动、功能增强与维护记录见 [CHANGELOG.md](CHANGELOG.md)。

双启动 U-Boot 支持 **复位键 + LED 恢复入口**（不读秒、不永久改 `BOOTCONFIG`）：按住复位键上电，蓝灯慢闪时松手 = 本次临时尝试槽 B 过渡固件（p17+p27）；继续按住到红灯常亮 = 无条件进入 Web failsafe；过渡固件卡死时同样按住到红灯常亮即可回到 U-Boot。

## 仓库分工

| 仓库 | 职责 |
| --- | --- |
| **ax1800pro-transition（本仓库）** | 构建双启动 U-Boot、过渡/维护固件、GPT 分区模板与 `fwgpt` 工具；统一维护刷机流程 |
| ax1800pro-iNextOS | 只构建 iNextOS 主线测试版固件资产（主线 Linux 6.18，内核 + rootfs + 模块） |
| ax1800pro-IMWrt | 只构建 IMWrt 固件（WiFi-YES / WiFi-NO）与同批 kmod |
| ax1800pro-fnos | 实验性构建 fnOS 主线测试版资产，供过渡安装器接入测试 |

**刷固件流程统一以本仓库为准**：其他仓库的 Release 只提供可刷写的固件文件，不再各自维护独立刷机步骤；iNextOS 主线测试版、fnOS 主线测试版与 IMWrt 在过渡固件的「服务 → 固件安装器」中在线选择和刷写。

## 工作流与发布家族

| 工作流 | 文件 | 触发方式 | 发布家族 | 说明 |
| --- | --- | --- | --- | --- |
| `build-uboot` | `.github/workflows/build-uboot.yml` | 手动 / `uboot/**` 变更 | `uboot-ax1800pro-dualboot-*` | 构建双启动 U-Boot（含复位键 LED 恢复入口） |
| `build-gpt` | `.github/workflows/build-gpt.yml` | 手动 / `repartition/gpt/**`、`package/fwgpt/**` 变更 | `gpt-ax1800pro-*` | 校验兼容/fnOS GPT 模板、编译统一 `fwgpt`、发布两套模板与工具 |
| `build-transition` | `.github/workflows/build.yml` | **每月 1 日北京时间 08:00** / 手动 / 非忽略改动 | `transition-ax1800pro-*` | 只构建过渡固件；内嵌当前仓库的 GPT 模板与 `fwgpt` 源码 |

- 每次构建后按发布家族分别保留最新一条 Release/Tag（过渡固件、U-Boot、GPT 三个家族互不影响）。

## 统一刷机流程

适用于 **首次刷入、从原厂/旧布局切换、或更新双启动环境**。顺序固定为：

> **重要：U-Boot 与 GPT 必须成对使用，二者是一套的。**
> 当前 GPT 布局（p18 `rootfs`、p20 `rootfs_legacy`、p27 `rootfs_1` 1GiB 过渡固件、p28 3GiB；兼容布局 p29 自适应填满，fnOS 专用布局 p29 固定 10GiB + p30 剩余空间）必须搭配支持两种模板的双启动 U-Boot 与过渡固件使用。仓库代码中的统一 `fwgpt` 与 U-Boot failsafe 都已适配兼容 GPT 和 fnOS GPT；但 `build-uboot` 没有定时任务，如果 U-Boot Web failsafe 上传 `gpt-fnos-template.bin` 时提示布局不支持，说明当前 U-Boot Release 尚未包含 fnOS p29/p30 适配，可先在过渡固件安装器的 GPT 卡片中写入 fnOS GPT，或手动触发 `build-uboot` 重新构建并刷入新版 U-Boot。不要混用旧版 U-Boot、旧 GPT 或其他项目的 GPT，否则 GPT 容量适配、分区名与启动槽位可能不一致，导致刷写失败或无法启动。

> **1. 刷 GPT 分区 → 2. 更新双启动 U-Boot → 3. 刷入过渡固件 → 4. 在过渡固件中安装目标系统**

常规只升级过渡固件或目标系统时，不需要重复第 1、2 步。

### 刷前准备

1. **备份 p15 ART**：ART 含本机 WiFi 校准数据，刷机前务必先用现有系统或工具备份 p15。
2. **eMMC 容量无需手动匹配**：过渡固件里的 `fwinstaller` 和双启动 U-Boot 都会读取本机 eMMC 实际容量，自动调整 GPT 结束扇区（兼容模板调整 p29；fnOS 模板保持 p29 固定 10GiB 并调整 p30）；只需使用 `ax1800pro-transition` 发布的 GPT 模板，不要上传旧布局或其他项目的 GPT。**U-Boot 与 GPT 必须成对：刷入新 GPT 后必须同步刷入配套的新版双启动 U-Boot。**
3. **准备文件**（全部来自 `ax1800pro-transition`）：
   - GPT 模板：`gpt-inextos-template.bin`（兼容布局，p29 自适应）与 `gpt-fnos-template.bin`（fnOS 专用，p29 固定 10GiB + p30 自适应）；上传后由 U-Boot 或过渡固件安装器按本机容量自动生成主/备 GPT，不发布固定容量成品。
   - U-Boot：`uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin`（Release Tag 为 `uboot-ax1800pro-dualboot-*`）。
   - 过渡固件：`transition-ax1800pro-factory.bin`（首次刷入）或 `transition-ax1800pro-sysupgrade.bin`（已有过渡固件升级）。
4. **网络与断电**：电脑网线接 LAN 口；刷写 GPT、U-Boot、过渡固件期间严禁断电或拔线。
5. 写入新 GPT 会改变 p27～p29（fnOS 布局还包含 p30）分区布局，原有 p27/p28/p29（及 fnOS 布局的 p30）数据会失效；p18 保留给普通固件/IMWrt rootfs，内容不迁移。

### 第一步：先刷 GPT 分区

双启动 U-Boot 和过渡安装器都依赖新 GPT 的分区名（p18 `rootfs` 留给普通固件/IMWrt，p20 `rootfs_legacy`，p27 `rootfs_1` 放过渡固件，p16/p17 各扩容到 64MiB）。所以先写 GPT，再写 U-Boot 和过渡固件。

1. 设备断电后按住复位键上电，保持按住直到红灯常亮（约 4 秒），浏览器打开 `http://192.168.1.1` 的 **U-Boot Web failsafe**。若只是想临时进槽 B 过渡固件：按住复位键，蓝灯慢闪时松手即可（不影响 BOOTCONFIG）。
2. 进入 **固件升级**页面。U-Boot 会自动识别上传文件类型：GPT 文件识别为 **Partition Table (GPT)**，不会当作普通固件写入分区。
3. 选择对应模板：普通固件/iNextOS/IMWrt 用 `gpt-inextos-template.bin`；fnOS 用 `gpt-fnos-template.bin`（通常直接在过渡固件安装器的 GPT 卡片中切换，内置模板无需下载）。U-Boot 会读取本机 eMMC 总扇区数，按模板自动重算 p29（或 fnOS 的 p30）结束扇区并修正保护性 MBR，支持 64G / 128G / 256G 自动适配。
4. 点击上传并等待页面显示刷写完成。U-Boot 会擦除并写入 **主 GPT（LBA 0–33）** 和 **盘尾备份 GPT（LBA N-33..N-1）**；不要在上传 GPT 后断电。
5. **不要直接重启回旧系统**：保持当前步骤，继续执行第二步更新 U-Boot。若设备当前 GPT 已是目标新布局且只想重刷主表，也仍需按第二步确认 U-Boot 与槽位一致。
6. 说明：U-Boot 上传 GPT 时已同时写入主、备 GPT，无需再手动补写盘尾备份；若之后在过渡固件里重新执行「刷入 GPT」，`fwinstaller` 也会再次按本机容量生成并写入主/备 GPT。

### 第二步：更新双启动 U-Boot

1. 仍在 `http://192.168.1.1` 的 U-Boot Web failsafe 页面，进入 **U-Boot 升级/固件升级**入口（具体按钮以当前 U-Boot 页面为准）。
2. 选择 `build-uboot` Release 的 `uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin` 上传并刷写。**修复版 U-Boot（`20261225-094322` 及之后）会同时更新 `0:APPSBL` 与 `0:APPSBL_1`；如果当前运行的还是旧版/原厂 U-Boot，第一次刷写只会写 `0:APPSBL`，重启进入新版后需要再刷一次同一个文件，才能把 `0:APPSBL_1` 也同步成修复版。**
3. 等待页面提示刷写成功；**严禁断电**。完成后重启设备，再次按住复位键到红灯常亮进入新 U-Boot Web failsafe。
4. 验证新 U-Boot：
   - 首页/固件页应出现重排版后的「U-Boot 双启动」卡片（槽 A/B 双选项卡 + 当前槽高亮），并显示当前启动槽和切换按钮；
   - 固件升级页出现刷写目标槽选择（槽 A / 槽 B），并显示槽用途说明（槽 A 给普通固件/IMWrt 以及 iNextOS/fnOS 的 p16 内核，槽 B 仅给过渡固件）；
   - 若看不到卡片，说明刷入的不是 `uboot-ipq60xx-jdcloud_re-ss-01-dualboot-*.bin`（Release `uboot-ax1800pro-dualboot-*`）或仍运行旧 U-Boot，重新确认文件后重刷。
   - **U-Boot 与 GPT 是一套的**：如果第一步刷入了新布局 GPT，这一步必须刷配套新版 U-Boot；旧 U-Boot 不认识新 p29 布局。
5. 此时按新 GPT 的槽位定义：**槽 A = `0:HLOS`（p16）+ `rootfs`（p18，普通固件/IMWrt）；槽 B = `0:HLOS_1`（p17）+ `rootfs_1`（p27，过渡固件）**。过渡固件放槽 B；iNextOS / fnOS 使用槽 A 的 p16 内核，内核命令行固定 `root=/dev/mmcblk0p29`，根文件系统在 p29（fnOS 的 /vol1 存储位于 p30）。
   - **普通固件只用槽 A**：其他 OpenWrt/ImmortalWrt 固件请通过 U-Boot Web 刷到槽 A（写 p16+p18 并绑定 bootconfig=0）；槽 B 仅用于过渡固件，普通固件误选槽 B 会覆盖 p17+p27 过渡环境。

### 第三步：刷入过渡固件

#### 场景 A：首次刷入或从原厂/其他系统切换

1. 在新 U-Boot Web failsafe 的 **固件升级**页选择刷写目标槽为 **槽 B（p17）**。
2. 上传 `transition-ax1800pro-factory.bin`，等待刷写完成。U-Boot 会写入 p17 内核和 p27（`rootfs_1`）过渡 rootfs，并把 `bootconfig` 的 firmware 槽位设为槽 B（`rootfs=1`），下次启动从 p17 引导；若原 BOOTCONFIG 损坏或缺失，刷写时会自动重建默认条目并同步主/备分区。
3. 重启（或页面提示重启），设备应进入过渡固件。浏览器打开 `http://192.168.1.1`，默认用户 `root`、空密码。 无线默认：5G CN 信道 36 HE80 / 2.4G CN 信道 1 HE20，WPA2-PSK 密码 `12345678`（可进入无线页修改）。
4. 首次进入过渡固件后，确认系统正常运行、eMMC 分区表为双启动布局。U-Boot 已同时写入主/备 GPT；进入过渡固件后可再通过安装器核对或重刷 GPT，但不要使用旧版布局模板覆盖新 GPT。


#### 场景 B：已有过渡固件，仅升级过渡固件

> 过渡固件内 **系统 → 备份与更新** 的标准固件更新入口已在 Bootdeck 中禁用，只提示到 U-Boot 更新过渡固件；不要在过渡固件内通过 sysupgrade 覆盖当前根文件系统。

1. 断电后按住复位键上电，继续按住到红灯常亮进入 U-Boot Web failsafe。
2. 在 U-Boot **固件升级**页选择刷写目标槽为 **槽 B（p17）**，上传 `transition-ax1800pro-sysupgrade.bin`（或 `transition-ax1800pro-factory.bin`），等待写入完成；U-Boot 会更新 p17 内核槽与 p27 过渡 rootfs，不会改动槽 A 的 p16/p18 或 p28/p29/p30。
3. 重启回到过渡固件；无需重刷 GPT 和 U-Boot。若升级后启动槽未指向槽 B，可在 U-Boot 页面把下次启动槽切到槽 B 后重启。

#### 场景 C：从过渡固件进入目标系统

过渡固件启动并联网后，进入 **服务 → 固件安装器**：

1. 若尚未写入/确认 GPT，在安装器 GPT 卡片选择对应布局（兼容 GPT 或 fnOS 专用 GPT）：兼容布局供 iNextOS/IMWrt 使用，fnOS 布局供 fnOS 使用。模板与统一 `fwgpt` 均已内置在过渡固件中（不再从 fnOS Release 下载），按实际 eMMC 容量生成并写入主/备 GPT，同时把主/备 BOOTCONFIG 强制设为槽 B，完成后重启固定回到过渡固件。新装环境已完成第一步 GPT 时不要重复清空数据。
2. iNextOS / fnOS：选择对应卡片（卡片会显示 Git 当前固件名称与构建时间；fnOS 标注「主线测试」，仅建议测试），可先点 **「预检」**，再点击 **「刷入此版本」**。正式刷入前会自动预检，并按目标校验 GPT 布局（iNextOS 要求兼容 GPT，fnOS 要求 fnOS 专用 GPT；布局不符会直接拒绝并提示先切换 GPT）：
   - **iNextOS**：先格式化 p28 并挂载，再尝试把旧 p29 的 `/etc` 备份到 `p28/fwinstaller-backup`，然后格式化 p29；下载并校验 `leileia-bot/ax1800pro-iNextOS` 最新 Release（含 `install-to-emmc.sh` 必须为 p29 自适应布局），写入 p16 内核和 p29 rootfs，**保留 p17+p27 过渡固件和 p18**，最后自动执行 `fwgpt bootslot 0` 切回槽 A；完成后手动重启即进入 iNextOS。
   - **fnOS**：先格式化 p28 并挂载，再尝试把旧 p29 的 `/etc` 备份到 `p28/fwinstaller-backup`，然后格式化 p29 与 p30；下载并校验 `leileia-bot/ax1800pro-fnos` 最新 Release（要求 `install-to-emmc.sh` 为 p29 固定 10GiB + p30 布局，旧 p28 布局或布局不匹配的 Release 会被拒绝），写入 p16 内核和 p29 rootfs，保留 p17+p27 过渡固件和 p18，切回槽 A；完成后手动重启即可，默认 SSH `root/root`；fnOS 只开放 `wan` 单网口用于网络配置，首次启动由上级路由器 DHCP 分配 IPv4/IPv6，`lan1/lan2/lan3` 与 `eth0` 仅在 fnOS 原生网络设置页展示状态、不参与网口设置；无 WiFi AP、无 NAT、无 DHCP 服务，不再固定 `192.168.1.1`；管理地址从主路由 DHCP 客户端列表获取。
3. IMWrt：选择 **WiFi-YES** 或 **WiFi-NO**，点击 **「刷入此版本」**；见下一节「IMWrt 单独说明」。
4. 安装期间不要断电；页面底部会显示分步进度和实时日志。iNextOS / fnOS 安装后手动重启；IMWrt 写入 p16+p18 后自动切换槽 A 并重启。

### 从目标系统返回过渡固件（槽 B）

iNextOS 中没有过渡固件的 `fwgpt` 命令，但新构建的 iNextOS 已内置 `switch-bootslot-inextos.py`（路径 `/usr/local/sbin/switch-bootslot-inextos.py`），在 iNextOS SSH 中直接运行即可把主/备 BOOTCONFIG 的 `0:HLOS`、`rootfs`、`0:WIFIFW` 同步设回槽 B（不会自动重启）：

```sh
python3 /usr/local/sbin/switch-bootslot-inextos.py 1
sync
```

看到 `bootslot=1 written, matched=3` 后手动执行 `reboot`，即可回到槽 B（p17+p27）过渡固件；把参数改为 `0` 则切回槽 A（iNextOS）。旧镜像若还没有该脚本，可先从本仓库上传 `scripts/switch-bootslot-inextos.py` 到设备，或直接通过 U-Boot Web failsafe 切回槽 B。

fnOS 当前未内置切槽脚本；需要返回过渡固件时，断电后按住复位键上电，继续按住到红灯常亮进入 U-Boot Web failsafe，把下次启动槽切回槽 B 后重启即可。任何目标系统无法启动时，也都可通过 U-Boot Web failsafe 切回槽 B。

### 刷机后检查

- 重启进入 iNextOS 后：确认 p29 根文件系统已自动扩容；p28 挂载到 `/downloads`；WiFi/网络接口正常。首次启动默认 WiFi（以最新构建为准）：SSID `iNextOS-WiFi`、密码 `12345678`、5GHz CN 信道 36 / 80MHz；Web 切到 2.4GHz 时固定 CN 信道 1 / 20MHz；同一时间仅启用一个 AP。
- 重启进入 fnOS 后：确认 p29 自动扩容为 10GiB 系统 rootfs、p30 挂载为 `/vol1` 存储；默认 SSH `root/root`；只开放 `wan` 网口，首启由上级路由器通过 DHCP 分配 IPv4/IPv6，在主路由/光猫 DHCP 客户端列表查看 fnOS 分配的 IP；`lan1/lan2/lan3` 与 `eth0` 仅在 fnOS 原生网络设置页显示状态、不参与网口设置；不再固定 `192.168.1.1`，无 WiFi AP、无 `8099` 管理页、无 NAT/DHCP 服务。
- 重启进入 IMWrt 后：确认 p28 挂载为离线 kmod 源、p29 挂载为数据盘；WiFi-YES 最新构建首启默认 5G CN 信道 36 HE80 / 2.4G CN 信道 1 HE20，双频同名 SSID `✈`，WPA2-PSK 密码 `12345678`。

> **关于默认值版本差异**：以上 iNextOS / IMWrt 的 WiFi 默认值对应各固件仓库当前 `main` 代码；GitHub 上最新 Release 如果是在统一 WiFi 默认值之前构建的旧包，实际默认 SSID、信道或密码可能仍是旧值。首次连接请以目标系统的 WiFi 管理页或实际配置为准；重新触发构建并发布后才会应用新默认值。fnOS 已收敛为只开放 `wan` 单网口的轻 NAS，不再提供默认 WiFi、桥接或 LAN 网口配置。
- 若无法启动：断电后按住复位键上电，继续按住到红灯常亮，进入 U-Boot Web failsafe，查看当前启动槽并切回槽 B 进入过渡固件重新安装；不要反复插拔电源。若过渡固件能启动但卡死，同样按住复位到红灯常亮即可回到 U-Boot（不会再次被送进槽 B）。

## IMWrt 单独说明

IMWrt 的刷写同样通过本仓库过渡固件的 **服务 → 固件安装器** 完成，但安装行为与 iNextOS 不同：

- 入口选择 **IMWrt WiFi-YES** 或 **IMWrt WiFi-NO**，安装器会自动取 `ax1800pro-IMWrt` 对应变体的最新时间戳 Release。
- 安装器按 `fwinstaller` 实际顺序执行：先格式化 p28 并挂载，尝试把旧 `/etc/config` 备份到 p28，再格式化 p29；随后下载 sysupgrade 与同批 `kmod-*.zip`，解压 kmod 到 `/mnt/mmcblk0p28/` 根目录（先清空旧 `packages/` 再解压，供开机后的 `file:///mnt/mmcblk0p28/packages/packages.adb` 本地离线源使用）。
- 安装器把该 sysupgrade 包解包，取出其中的 `kernel` 与 `root` 直接写入 p16 内核槽和 p18 rootfs 槽（不依赖 `sysupgrade` 的分区选择），写完后再用 `fwgpt bootslot 0` 把启动槽切回槽 A 并**自动重启**；p29 保持为空 ext4 数据盘，IMWrt 首次启动后自动挂载到 `/mnt/mmcblk0p29`，p27 过渡固件保持不动。
- 变体差异、首次使用配置、kmod 离线源和构建细节见 [`ax1800pro-IMWrt`](https://github.com/leileia-bot/ax1800pro-IMWrt) 仓库 README。

## SSH 等价操作（过渡固件内）

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller dashboard                         # 主页只读状态数据（CPU/温度/内存/eMMC/分区/系统）
/usr/sbin/fwinstaller preflight inextos-mainline [tag]   # 安装前预检（兼容 GPT）
/usr/sbin/fwinstaller preflight fnos-mainline [tag]     # fnOS 安装前预检（fnOS 专用 GPT）
/usr/sbin/fwinstaller gpt inextos    # 写入兼容 GPT 并强制切槽 B
/usr/sbin/fwinstaller gpt fnos       # 写入 fnOS 专用 GPT（p29 10GiB + p30）并强制切槽 B
# 手动 reboot 回到过渡固件
/usr/sbin/fwinstaller start inextos-mainline [tag]
/usr/sbin/fwinstaller start fnos-mainline [tag]   # fnOS 安装（需 fnOS 专用 GPT）
/usr/sbin/fwinstaller start imwrt-yes [tag]     # 或 imwrt-no；默认取最新时间戳 Release
/usr/sbin/fwinstaller start-local imwrt-yes /mnt/mmcblk0p28/upload/imwrt-yes [tag]
/usr/sbin/fwinstaller start-openwrt /mnt/mmcblk0p28/upload/sysupgrade.bin   # 也可直接传 factory.bin（FIT+squashfs）
/usr/sbin/fwinstaller start-kernel-only [tag]   # iNextOS 仅 p16 内核 + p29/lib/modules
/usr/sbin/fwinstaller start-kmod-only imwrt-yes [tag]
/usr/sbin/fwinstaller history | backups
/usr/sbin/fwinstaller restore-config inextos    # 恢复 p28 最新配置备份
# iNextOS：手动 reboot 进入目标系统；IMWrt：直接写入 p16+p18 后自动重启
```

## 双启动 U-Boot

- 源码补丁位于 `uboot/patches/0001-failsafe-dual-boot-slot.patch`、`uboot/patches/0002-reset-key-led-recovery.patch`，说明见 `uboot/README.md`；由 `.github/workflows/build-uboot.yml` 自动构建并发布 `uboot-ax1800pro-dualboot-*` Release，**无定时任务**。
- 复位键恢复入口：按住复位键上电，蓝灯慢闪时松手 = 本次临时尝试槽 B 过渡固件（`p17`+`p27`，只设内存变量 `boot_slot_override=1`，不写 `BOOTCONFIG`）；继续按住约 4 秒到红灯常亮 = 无条件进入 Web failsafe。槽 B 预检失败红灯快闪 3 次后自动进 Web failsafe；过渡固件卡死时按住复位到红灯常亮即可回 U-Boot。
- Web failsafe 空闲红灯常亮，上传/处理中蓝灯常亮，成功绿灯常亮，失败红灯常亮；9008 / `failsafe` 环境变量兜底保留。
- Web failsafe 固件刷写页新增刷写目标槽（槽 A `0:HLOS`+`rootfs`，槽 B `0:HLOS_1`+`rootfs_1`）以及启动槽切换按钮；`/bootslot` 接口读写 `bootconfig`。
- Web failsafe 界面已重排版：顶部状态栏 + 深色侧栏，系统信息页为双卡仪表盘 + 双启动卡片 + 分区通栏，固件/ART 等上传页为 8/4 工作台布局，移动端自动单列；「U-Boot 双启动」卡片提供槽 A/B 双选项卡、当前槽高亮与刷写目标选择。
- Web failsafe 上传 GPT 时自动按本机 eMMC 容量适配模板并修正保护性 MBR，同时写入主 GPT（LBA0–33）和盘尾备份 GPT（N-33..N-1），兼容 64G / 128G / 256G：兼容模板保持 p1–p28 不变并把 p29 扩展到 last usable LBA；fnOS 模板保持 p29 固定 10GiB，把 p30 扩展到 last usable LBA。
- 槽 B 配合 GPT：p18 命名 `rootfs` 留给普通固件/IMWrt，p20 命名 `rootfs_legacy`，p27 命名 `rootfs_1` 放 1GiB 过渡固件，p16/p17 各扩容至 64MiB；fnOS 专用布局另将 p29 固定为 10GiB `rootfs_large`，p30 命名 `fnos_data` 作为 `/vol1` 存储。
- 过渡安装器安装 iNextOS / fnOS 时只写 p16+p29、保留 p17/p18/p27，完成后用 `fwgpt bootslot 0` 自动切回槽 A；因此从 p17 过渡固件安装完目标系统重启即进入 p16，无需再次进 U-Boot 切槽。

## 过渡固件说明

- 基于 OpenWrt `openwrt-25.12` 稳定分支自带的 6.12 内核与亚瑟 DTS（跟随分支最新 6.12.x 小版本，当前 6.12.122），保留 BTF/eBPF/KPROBES。
- 内置 DaeStudio：`daed-next` 面板、`dae` 数据面及 GeoIP/GeoSite。
- 内置 **服务 → 固件安装器**：使用本地 `fwgpt` 按 `/sys/class/block/mmcblk0/size` 动态生成兼容 / fnOS 两套主/备 GPT（写 GPT 后自动把主/备 `BOOTCONFIG` 强制设为槽 B），并提供 `curl`、`xz`、`unzip`、`e2fsprogs`、`kmod-fs-ext4` 等工具链。
- 安装 iNextOS / fnOS / IMWrt 前都会先格式化 p28 并挂载，再尝试备份旧配置到 p28，然后格式化 p29（fnOS 还会格式化 p30 为 `fnos_data`）；普通 OpenWrt / factory.bin 保留 p28 数据，p29 已有文件系统时保留、无文件系统时准备为 ext4；p27 为过渡固件保留区，p18 留给普通固件/IMWrt；支持 iNextOS 主线测试版、fnOS 主线测试版、IMWrt WiFi-YES / WiFi-NO。
- 过渡固件启动后由 `S99p29-automount` 检查 p29：已有有效文件系统则自动挂载到 `/mnt/mmcblk0p29`，仍为 raw 时跳过并记录日志，不自动格式化。
- 过渡固件默认 WiFi：5G CN 信道 36 HE80、2.4G CN 信道 1 HE20，WPA2-PSK 密码 `12345678`；管理地址 `http://192.168.1.1`，默认 `root` 空密码；系统 → 备份与更新页的标准固件更新入口已禁用，更新过渡固件请在 U-Boot 内操作，更新普通固件请在固件安装器内操作。
- 内置自研 **Bootdeck** 深色恢复主题与移动端适配；主页数据来自只读 `fwinstaller dashboard`，界面布局与维护细节见 [CHANGELOG.md](CHANGELOG.md)。
- `build-transition` 每月 1 日北京时间 08:00 自动解析最新 OpenWrt `openwrt-25.12` 分支并使用其自带的 6.12.x 内核，同时通过 `scripts/update-plugins.py` 同步上游最新 `daed-next`、`dae`；Bootdeck 主题随仓库本地构建，不再从上游覆盖；版本信息写入 `build-versions.txt` 和 Release 说明。
- 过渡固件 Release 产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro.manifest`、`build-versions.txt`、`openwrt-commit.txt` 及 `sha256sums.txt`（构建配置未启用 initramfs，不发布 initramfs.itb）。GPT 模板/布局说明与 `fwgpt` 工具由 `build-gpt` 单独发布。

## GPT 分区工作流

- `.github/workflows/build-gpt.yml` 单独构建 GPT 模板与 `fwgpt` 工具，触发条件为手动 `workflow_dispatch` 或 `repartition/gpt/**`、`package/fwgpt/**`、校验脚本变更；**没有定时任务，不参与每月 1 日自动构建**。
- 产物发布在 `gpt-ax1800pro-*` Release：兼容 GPT 模板 `gpt-inextos-template.bin`、布局说明 `gpt-layout.txt`；fnOS GPT 模板 `gpt-fnos-template.bin`、布局说明 `gpt-fnos-layout.txt`；统一 `fwgpt`（Linux x86_64 测试/生成用）、`fwgpt.c`、`gpt-validate.txt`、`build-info.txt`、`sha256sums.txt`；不再发布带 64G/128G/256G 固定容量文件名的成品。
- 工作流内本地校验：在 64G/128G/256G 测试扇区数上分别对兼容模板和 fnOS 模板运行统一 `fwgpt adjust`，校验主/备份 GPT 头部 CRC、条目 CRC、p1–p28 不变、兼容布局 p29 结束边界、fnOS 布局 p29 固定 10GiB 与 p30 结束边界；并运行 `bootslot` 回归测试。
- 实际设备上由过渡固件安装器调用内置统一 `fwgpt adjust`（兼容模板与 fnOS 模板都已内置于 `luci-app-fwinstaller`），或由双启动 U-Boot 的 failsafe 在上传 GPT 时按真实 eMMC 容量生成并写入主/备 GPT，不依赖固定容量的 GPT 二进制，也不依赖 fnOS Release 的 GPT 资产。

## 固件安装器与 Bootdeck 概览

- 安装器采用 Bootdeck 三段式 deck：**系统安装**、**启动与槽位**、**维护与日志**；顶部状态总览显示当前启动槽、GPT 布局、内核、eMMC 健康与槽 A / 槽 B 校验状态。
- 系统安装支持 iNextOS 主线测试版、fnOS 主线测试版、IMWrt WiFi-YES / WiFi-NO、普通 OpenWrt / ImmortalWrt；GitHub 固件直连拉取，普通固件支持本地上传或网址下载；安装前支持一键预检并按目标校验 GPT 布局（iNextOS/IMWrt 要求兼容 GPT，fnOS 要求 fnOS 专用 GPT），切槽前校验目标槽内核与 rootfs；完成弹窗会提示是否需要手动重启。
- GPT 卡片支持一键切换/重写兼容 GPT（p29 自适应）与 fnOS 专用 GPT（p29 10GiB + p30），写入主/备 GPT 后自动强制槽 B。
- 主页动态展示槽 A/B、已安装系统、p1–p30 分区表（含 fnOS p30 存储）、eMMC 健康与内存/CPU/温度；启动与槽位支持槽 A / B 切换、设为默认启动槽与立即重启；维护与日志支持安装进度、配置备份恢复、安装历史与原始日志导出。危险操作使用主题内确认弹窗。
- 详细界面调整、功能增强与版本维护记录统一见 [CHANGELOG.md](CHANGELOG.md)。
