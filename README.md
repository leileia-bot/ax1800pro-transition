# ax1800pro-transition

京东云亚瑟 AX1800 Pro（RE-SS-01 / IPQ6000）通用**过渡/维护固件**。

- 内核：**Linux 6.12.120**（OpenWrt 25.12 固定提交 `97babd92c683ee736541fddbbfd21813d8538dae`）
- 运行位置：p16 内核 + p18 rootfs；修改 p27/p28 的 GPT 不会影响 p16/p18
- 主题：`luci-theme-vantage`
- 无线：ath11k + `wpad-openssl`，默认 WiFi 开启（5G CN ch36 HE80 / 2.4G CN ch1 HE20）
- DaeStudio：`daed-next` v2.0.9 面板 + `dae` v2.1.3 数据面 + geoip/geosite；内核开启 BTF/eBPF 供 dae CO-RE 使用
- **不安装 OpenClash**
- 刷机工具链全部集成在固件内：`luci-app-fwinstaller`（含内置 fnOS / iNextOS 两份主 GPT 与盘尾备份 GPT）、`curl`、`ca-bundle`、`xz`、`xz-utils`、`e2fsprogs`（`mkfs.ext4`）、`blkid`、`kmod-fs-ext4`；目标系统的安装脚本、内核、rootfs 在固件内下载并按 Release `sha256sums.txt` 校验

## 使用流程

固件内置 LuCI「服务 → 固件安装器」（「重启」同样位于「服务 → 重启」），支持两阶段刷机：

1. 选择目标并点击 **「1. 刷入 GPT」**（两者分区布局不同，GPT 文件已内置在固件）
   - 想刷 fnOS：写 fnOS 新 GPT（p27=15GiB rootfs、p28=212.48GiB 存储）
   - 想刷 iNextOS：写 iNextOS 旧 GPT（p27=3GiB 下载区、p28=224.48GiB rootfs）
2. 手动重启，设备仍从 p16+p18 进入本过渡固件
3. 回到「固件安装器」，点击对应目标的 **「2. 刷入系统固件」**
   - 自动下载该目标 GitHub Release 最新版，校验 SHA256 后刷入 p16 内核和目标 rootfs
   - 页面把挂载/格式化、逐文件下载、SHA256 校验、写入内核与 rootfs 显示为逐条进度卡片：下载实时显示百分比、已下载/总大小、速度和耗时；完成后保留记录并显示下一条，原始日志折叠在页面底部
   - 完成后按提示手动重启进入新系统

也可通过 SSH 执行：

```sh
/usr/sbin/fwinstaller status
/usr/sbin/fwinstaller gpt fnos         # 或 inextos
# 手动 reboot 回到本固件
/usr/sbin/fwinstaller start fnos       # 或 inextos
# 手动 reboot 进入目标系统
```

管理地址：`http://192.168.1.1`，默认用户 `root`，空密码。

## 刷入本过渡固件

U-Boot Web 刷入 `transition-ax1800pro-factory.bin`；已有过渡固件升级使用 `transition-ax1800pro-sysupgrade.bin`。详见发布说明。
