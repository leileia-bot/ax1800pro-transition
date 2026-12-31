# AX1800 Pro 双启动 U-Boot

上游：`chenxin527/uboot-qsdk12.5-build`，固定提交 `9ce315735ac88fd0a7c7697bc527a8616ed0a972`。
补丁：按顺序应用 `patches/0001-failsafe-dual-boot-slot.patch`、`patches/0002-reset-key-led-recovery.patch`，前端覆盖文件：`fsdata/layout.css`、`fsdata/bootslot.js`，由 `.github/workflows/build-uboot.yml` 自动构建并发布。

## U-Boot 与 GPT 必须成对使用

U-Boot 和 GPT 模板是一套双启动布局，必须成对更新：

- 本 U-Boot 的 GPT 上传适配逻辑同时识别两套 `gpt-ax1800pro-*` 模板：兼容模板保持 p18 `rootfs`（普通固件/IMWrt）、p20 `rootfs_legacy`、p27 `rootfs_1` 1GiB 过渡固件、p28 `UserData` 3GiB、p29 `rootfs_large` 自适应填满剩余空间；fnOS 模板保持 p29 `rootfs_large` 固定 10GiB，并把新增的 p30 `fnos_data` 扩展到 last usable LBA。
- 不要用旧 U-Boot 配新 GPT，也不要用本 U-Boot 配旧布局或其他项目的 GPT；混用会导致 GPT 边界适配、分区名或槽位定位错误，可能刷写失败或无法启动。
- 每次修改 GPT 布局，必须同时重新构建并刷入本 U-Boot；过渡固件也要使用同仓库配套版本。
- 如果当前 U-Boot Release 早于 fnOS GPT 适配（`build-uboot` 无定时任务，需要手动触发或等待 `uboot/**` 变更构建），可先在过渡固件安装器的 GPT 卡片写入 fnOS GPT，无需从 U-Boot 上传 fnOS 模板；需要从 U-Boot Web 上传 `gpt-fnos-template.bin` 时，请先重新构建并刷入包含 fnOS p29/p30 适配的新版 U-Boot。

## 复位键 + LED 恢复入口（不读秒、不永久改 BOOTCONFIG）

上电/重启时按住复位键（GPIO9），看灯操作，无需数秒：

| 操作 | 灯效 | 结果 |
| --- | --- | --- |
| 按住复位键 | 蓝灯慢闪（每 500ms 亮灭切换） | 进入恢复菜单 |
| 蓝灯慢闪时松手 | 蓝灯灭 | 尝试本次从槽 B 启动（p17 内核 + p27 `rootfs_1`） |
| 继续按住约 4 秒直到红灯常亮 | 红灯常亮 | 无条件进入 Web failsafe（`http://192.168.1.1`） |
| 松手后槽 B 预检失败 | 红灯快闪 3 次后常亮 | 自动进入 Web failsafe |
| 槽 B 预检通过 | 绿灯亮约 0.3 秒 | 临时从槽 B 启动 |

- 槽 B 预检在 U-Boot 内直接读取 eMMC：p17 `0:HLOS_1` 首 4 字节必须是 FIT（`d0 0d fe ed`）或 uImage（`27 05 19 56`）；p27 `rootfs_1` 必须是 squashfs（`hsqs`）或 ext4（偏移 1080 字节 `53 ef`）。
- 从复位键启动槽 B 只设置内存环境变量 `boot_slot_override=1`，由 `bootipq` 在一次启动内选用 `0:HLOS_1` + `rootfs_1`；**不写 eMMC、不执行 `saveenv`**，因此不会永久改 `BOOTCONFIG`。进入 Web failsafe 或 `bootipq` 失败时会自动清除该变量。
- 过渡固件能启动但卡死时，直接按住复位键直到红灯常亮即可回到 U-Boot Web failsafe，不会再次被送进槽 B 形成死循环（第一版“只靠按住时间区分短按/长按”的缺陷已修正）。
- 指示灯语义统一：Web failsafe 空闲 = 红灯常亮；固件上传/处理中 = 蓝灯常亮；成功 = 绿灯常亮；失败 = 红灯常亮；槽 B 预检失败 = 红灯快闪 3 次后常亮。
- 默认只识别 `/keys/reset`；旧的“任意按键按住 3 秒进入 failsafe”逻辑已移除。9008 模式与 `failsafe` 环境变量的红灯倒计时兜底保持不变。
- 无按键时行为不变：按 `BOOTCONFIG` 默认槽正常启动，不增加等待。

## Web failsafe 增强

新版 Web failsafe 重排版（`fsdata/layout.css` 追加到上游 `style.css`，`fsdata/bootslot.js` 覆盖补丁版本，均支持浅/深色主题与移动端）：

- 顶部新增 sticky 状态栏（AX1800 Pro · U-Boot Web Failsafe），侧栏改为深色导航，卡片统一圆角、柔和阴影与层级标题。
- 系统信息页改为 12 列仪表盘布局：设备信息与存储信息并排双卡，键值行变为信息块，分区表独立通栏；桌面端更紧凑、移动端自动回落为单列。
- 固件/ART/CDT/PTABLE/SIMG/Initramfs/MIBIB 上传页改为 8/4 工作台布局：左侧上传卡，右侧警告侧栏（<=1100px 自动单列）；拖拽区与按钮重新设计。
- 固件刷写页与系统信息页的「U-Boot 双启动」卡片重构为槽 A/B 双选项卡 + 当前槽高亮 + 刷写目标区块：
  - 显示当前启动槽，可在槽 A（p16）与槽 B（p17）之间切换；接口为 `GET/POST /bootslot`，写入 `bootconfig set firmware 0/1`。
- BOOTCONFIG 损坏、缺失或缺少 `0:HLOS`/`rootfs`/`0:WIFIFW` 条目时，切槽或刷写固件会自动重建默认 bootconfig 并同步主/备分区；若 SBL 未把有效配置加载到 SMEM，`bootipq` 会回退读取 eMMC BOOTCONFIG。
- 上传 firmware 时可选刷写目标：
  - 槽 A：写 `0:HLOS` + `rootfs`，绑定 `bootconfig set firmware 0`；
  - 槽 B：写 `0:HLOS_1` + `rootfs_1`，绑定 `bootconfig set firmware 1`。
- 刷写目标槽用途：**槽 A（p16+p18）给普通固件 / IMWrt，以及 iNextOS / fnOS 的 p16 内核启动（rootfs 在 p29）；槽 B（p17+p27）只给过渡固件**。普通固件请选槽 A；目前槽 B 仅拒绝 JDCloud 官方多分区固件（`FW_TYPE_JDCLOUD`），普通 FIT/Sysupgrade 固件误选槽 B 仍会写入 p17+p27 并覆盖过渡固件，页面已加说明提示。
- 上传 GPT 时自动按本机 eMMC 实际容量适配模板：兼容模板保持 p1–p28 不变并把 p29 扩展到 last usable LBA（N-34），fnOS 模板把 p30 扩展到 last usable LBA；同步修正保护性 MBR，并写入主 GPT（LBA0–33）和盘尾备份 GPT（LBA N-33..N-1），兼容 64G / 128G / 256G。
- 首页（sysinfo）也显示当前槽与切换按钮。
- 原有 Web failsafe、Webterm、Web 上传固件流程保留；新增前端脚本与排版样式约 9KiB（gzip），U-Boot 未填充体积约 509KiB（640KiB 槽，余量仍超过 120KiB）。

## 启动链核对与兜底

- `bootipq` 在分区缺失、`rootfs`/`rootfs_1` 解析失败、内核读取失败或 FIT/legacy 格式无效等任意非零返回时，都会进入 Web failsafe，不再停在命令行。
- 刷入 U-Boot 时同时写 `0:APPSBL` 与 `0:APPSBL_1`（若 GPT 存在），避免 SBL 选择备用副本时仍运行旧 U-Boot。
  - 首次从旧版/原厂 U-Boot 升级到修复版（`20261225-094322` 及之后）时，第一次刷写仍由旧 U-Boot 执行，只会更新 `0:APPSBL`；重启进入修复版后需再刷一次同一个 `.bin`，把 `0:APPSBL_1` 同步为修复版。流程仍是：先 GPT → 再 U-Boot（同一文件刷两次）→ 过渡固件。
- SMEM 无有效 bootconfig 时，`bootipq` 从 eMMC 读取主 `0:BOOTCONFIG`，失败再读备 `0:BOOTCONFIG1` 并回写修复主分区；要求存在 `rootfs` 条目。
- U-Boot 与 `fwgpt bootslot` 都会在 bootconfig 缺失条目时补齐 `0:HLOS`/`rootfs`/`0:WIFIFW`；`fwgpt` 在主备均损坏时初始化默认表，保证切槽仍可完成。
- 槽 A 的 bootargs 修复了写入只读字符串的越界问题；每个槽都会生成 `root=PARTUUID=<uuid> gpt rootfsname=rootfs[_1]`，且每次 `bootipq` 强制刷新 `fsbootargs`。

## 启动槽与 GPT 对应关系

U-Boot `bootipq` 不是按 `0:HLOS` 的 bootconfig 值选内核，而是按 `rootfs` 的 `primaryboot` 选整套槽位：

| bootconfig | 内核分区 | rootfs 参数 | 期望 GPT 名称 |
| --- | --- | --- | --- |
| `rootfs=0` | `0:HLOS`（p16） | `rootfsname=rootfs` + `root=PARTUUID(rootfs)` | `rootfs` |
| `rootfs=1` | `0:HLOS_1`（p17） | `rootfsname=rootfs_1` + `root=PARTUUID(rootfs_1)` | `rootfs_1` |

主线 iNextOS 内核带 `CONFIG_CMDLINE_FORCE`，固定 `root=/dev/mmcblk0p29`，所以槽 A 从 p16 启动时忽略 U-Boot 传入的 rootfs 参数；过渡固件遵循 U-Boot 的 `rootfs_1` 参数。

当前双启动 GPT 把 p18 命名 `rootfs`（留给普通固件 / IMWrt sysupgrade）、p20 命名 `rootfs_legacy`、p27 命名 `rootfs_1`（1GiB 过渡固件 rootfs）、p28 `UserData` 3GiB；兼容布局把 p29 `rootfs_large` 填满剩余空间，fnOS 专用布局把 p29 `rootfs_large` 固定为 10GiB 系统分区，p30 `fnos_data` 填满剩余空间作为 `/vol1` 存储。这样 `rootfs=1` 会启动 p17 内核并挂载 p27 的过渡 rootfs，`rootfs=0` 会启动 p16 内核并挂载 p18 的普通固件 rootfs（iNextOS / fnOS 内核始终从 p29 挂载根文件系统）。GPT 模板与安装器已同步到该双启动布局。

## 无 TTL 使用

1. 按住复位键上电：蓝灯慢闪时松手 = 临时尝试槽 B 过渡固件；继续按住到红灯常亮 = 进入 `http://192.168.1.1` 的 U-Boot Web failsafe。若过渡固件卡死，同样按住复位到红灯常亮即可回到 Web failsafe。
2. 在“固件升级”页选择刷写目标槽并上传固件；成功后自动将所选槽设为下次启动项。上传 GPT 模板时会自动按本机 eMMC 容量调整 p29 并写入主/备 GPT。
3. 切换启动槽不需要刷固件，直接点“下次从槽 A/B 启动”，重启生效。
4. **从槽 B（p17+p27）过渡固件安装 iNextOS / fnOS**：新版过渡固件的安装器只写 p16 内核和 p29 rootfs，**不改 p17/p18/p27**；fnOS 还会初始化 p30 为 `/vol1` 存储。写完用 `fwgpt bootslot 0` 把 bootconfig 的 `0:HLOS`/`rootfs`/`0:WIFIFW` 切回 0（槽 A），手动重启直接进入 p16 的 iNextOS / fnOS。这样 p17+p27 过渡固件始终保留，不需要再进 U-Boot 切回 p16。
   - 注意：旧版过渡固件没有这个自动切槽，且旧版 `install-to-emmc.sh` 会同步覆盖 p17；必须先更新到包含新安装器的过渡固件（随 GPT 双启动布局一起构建发布）。
5. 纯 FIT（如 iNextOS `inextos-kernel.itb`，无附加 rootfs）仍可通过 Webterm 上传后执行 `flash 0:HLOS` 或 `flash 0:HLOS_1`（上传会设置 `fileaddr/filesize`）。

## 本地复现构建

```sh
git clone https://github.com/chenxin527/uboot-qsdk12.5-build.git
cd uboot-qsdk12.5-build
git checkout 9ce315735ac88fd0a7c7697bc527a8616ed0a972
sed -i 's/\r$//' u-boot-2016/failsafe/fsdata/index.html
patch -p1 < /path/to/0001-failsafe-dual-boot-slot.patch
patch -p1 < /path/to/0002-reset-key-led-recovery.patch
cp /path/to/uboot/fsdata/bootslot.js u-boot-2016/failsafe/fsdata/bootslot.js
cat /path/to/uboot/fsdata/layout.css >> u-boot-2016/failsafe/fsdata/style.css
./build.sh build jdcloud_re-ss-01
```

需要 `device-tree-compiler`、`bc`、`zip`、`perl` 的 `IO::Compress::Gzip`，以及 `terser`、`html-minifier-terser`、`clean-css-cli` 用于前端压缩。
