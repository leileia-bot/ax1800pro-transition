# AX1800 Pro 精简过渡固件

京东云亚瑟 RE-SS-01（AX1800 Pro / IPQ6000）专用的精简过渡/维护固件，基于 OpenWrt 25.12 最新快照构建，内置自写的 LuCI「固件安装器」插件，并集成 OpenClash + Mihomo（Clash Meta）arm64 内核，用于代理访问 GitHub 下载 Release。

## 定位

- 只做**刷机中转**：启动后从 LuCI 选择 iNextOS 或 fnOS，自动下载其 GitHub Release 到 p27，校验 SHA256 后刷 p16 内核和 p28 系统。
- 精简：保留基础 OpenWrt、LuCI、curl、xz、eMMC/ext4 挂载、刷机插件和 OpenClash（含预装 Meta 内核）；不集成 NAS、Docker 等大组件。
- 过渡系统刷在 **p16 内核 + p18 rootfs**；刷写目标系统时不动 p18，因此理论上可重复作为维护入口（需通过 U-Boot Web 刷 factory 启动）。

## 刷入过渡固件

1. 当前设备已经使用本系列 GPT 布局（p27=3GiB、p28=224.48GiB）。
2. 电脑设置静态 IP `192.168.1.2/24`，断电按住 Reset 上电进入 U-Boot Web。
3. 在 U-Boot Web 的“刷固件/factory”页面上传 `transition-ax1800pro-factory.bin`（不需要再刷 `gpt.bin`）。
4. 等待重启，浏览器访问 `http://192.168.1.1`，用户名 `root`，默认密码为空（首次登录后请自行改密）。

> 文件说明：`transition-ax1800pro-factory.bin` 是 12MiB 内核槽 + squashfs rootfs 的合并镜像，用于 U-Boot Web；`transition-ax1800pro-sysupgrade.bin` 是标准 OpenWrt sysupgrade 包（过渡系统内部升级用）。

## 使用「固件安装器」

进入 LuCI **系统 → 固件安装器**：

- 页面显示 iNextOS / fnOS 的最新 Release 标签；
- 点击「下载并刷入」并确认；
- 后台会依次：挂载 p27 到 `/mnt/p27` → 下载 Release 到 `/mnt/p27/fwinstaller-work` → 校验 SHA256 → 调用 `install-to-emmc.sh` 写入 p16 内核和 p28 rootfs；
- 完成后不会自动重启，需要手动重启进入新系统。

注意：

- 必须在过渡固件（从 p18 启动，`root=/dev/mmcblk0p18`）里使用；在 iNextOS/fnOS 里运行会因 p28 已挂载被拒绝。
- p16 当前是过渡固件的内核槽，刷写目标 Release 时会被覆盖；p18 过渡系统保持不变。
- 刷写期间切勿断电；p27 需要至少约 1.3GiB 可用空间。

## 使用 OpenClash 连接 GitHub

固件已内置 OpenClash 与 Meta 内核（`/etc/openclash/core/clash_meta`），默认**不开启**，避免未配置订阅时影响网络。

1. 进入 LuCI **服务 → OpenClash**，在「配置订阅」里添加你的订阅并完成更新；
2. 打开「启用 OpenClash」，模式建议 rule，勾选「路由自身代理」（默认已开），保存并应用；
3. 确认代理组中选择可用节点，访问 `https://github.com` 正常后，再回到「系统 → 固件安装器」下载 Release。

OpenClash 由路由器自身代理 GitHub 流量，固件安装器的 curl 下载会直接走代理，无需额外设置。

## 构建

GitHub Actions 每次从 `openwrt/openwrt` 的 `openwrt-25.12` 分支取最新提交，应用 `patches/25.12/` 的亚瑟板级补丁，复制 `package/luci-app-fwinstaller`、上游 OpenClash 插件和预装 Meta 内核包到源码树，生成精简 `.config` 后编译并发布 Release。

- 产物：`transition-ax1800pro-factory.bin`、`transition-ax1800pro-sysupgrade.bin`、`transition-ax1800pro.manifest`、`gpt.bin`、`gpt-backup.bin`、`sha256sums.txt`、`build-versions.txt`。
- 上游 OpenWrt 更新可能导致板级补丁或插件 API 冲突；构建失败会直接报错，不会产出坏版本。
- 过渡固件只用于刷机，不保证日常长期使用；日常请使用 iNextOS 或 fnOS。