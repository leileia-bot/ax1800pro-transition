#!/usr/bin/env python3
"""为 AX1800 Pro 过渡固件写入 6.12.120 内核配置（BTF/eBPF + 存储 + 网络）。"""
import pathlib
import sys

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
CONFIGS = [
    ROOT / "target/linux/generic/config-6.12",
    ROOT / "target/linux/qualcommax/config-6.12",
]

OPTS = {
    # 存储 / 分区 / 文件系统
    "CONFIG_EXT4_FS": "y",
    "CONFIG_EXT4_FS_POSIX_ACL": "y",
    "CONFIG_EXT4_FS_SECURITY": "y",
    "CONFIG_F2FS_FS": "y",
    "CONFIG_VFAT_FS": "y",
    "CONFIG_EXFAT_FS": "y",
    "CONFIG_NTFS3_FS": "y",
    "CONFIG_BLK_DEV_LOOP": "y",
    "CONFIG_EFI_PARTITION": "y",
    "CONFIG_MSDOS_PARTITION": "y",
    # 性能
    "CONFIG_CC_OPTIMIZE_FOR_SIZE": "n",
    "CONFIG_CC_OPTIMIZE_FOR_PERFORMANCE": "y",
    # BTF / eBPF / dae / DaeStudio
    "CONFIG_DEBUG_INFO": "y",
    "CONFIG_DEBUG_INFO_DWARF_TOOLCHAIN_DEFAULT": "y",
    "CONFIG_DEBUG_INFO_REDUCED": "n",
    "CONFIG_DEBUG_INFO_BTF": "y",
    "CONFIG_DEBUG_INFO_BTF_MODULES": "n",
    "CONFIG_BPF": "y",
    "CONFIG_BPF_SYSCALL": "y",
    "CONFIG_BPF_JIT": "y",
    "CONFIG_BPF_JIT_DEFAULT_ON": "y",
    "CONFIG_BPF_STREAM_PARSER": "y",
    "CONFIG_KPROBES": "y",
    "CONFIG_KPROBE_EVENTS": "y",
    "CONFIG_BPF_EVENTS": "y",
    "CONFIG_PERF_EVENTS": "y",
    "CONFIG_FTRACE": "y",
    "CONFIG_NET_INGRESS": "y",
    "CONFIG_NET_EGRESS": "y",
    "CONFIG_NET_CLS_ACT": "y",
    "CONFIG_NET_SCH_INGRESS": "y",
    "CONFIG_NET_CLS_BPF": "y",
    "CONFIG_XDP_SOCKETS": "y",
    "CONFIG_UNIX_DIAG": "y",
    "CONFIG_INET_DIAG": "y",
    "CONFIG_NETLINK_DIAG": "y",
    "CONFIG_PACKET_DIAG": "y",
    # 常用命名空间 / cgroup / 诊断
    "CONFIG_CGROUPS": "y",
    "CONFIG_NAMESPACES": "y",
    "CONFIG_NET_NS": "y",
    "CONFIG_UTS_NS": "y",
    "CONFIG_IPC_NS": "y",
    "CONFIG_USER_NS": "y",
    "CONFIG_PID_NS": "y",
    "CONFIG_SECCOMP": "y",
    "CONFIG_SECCOMP_FILTER": "y",
    "CONFIG_DEVTMPFS": "y",
    "CONFIG_DEVTMPFS_MOUNT": "y",
    "CONFIG_FANOTIFY": "y",
    "CONFIG_FANOTIFY_ACCESS_PERMISSIONS": "n",
    "CONFIG_INOTIFY_USER": "y",
    "CONFIG_MEMCG_V1": "n",
    "CONFIG_CPUSETS_V1": "n",
    "CONFIG_CGROUP_RDMA": "n",
    "CONFIG_CGROUP_DEBUG": "n",
    "CONFIG_CGROUP_BPF": "y",
    "CONFIG_FRAME_WARN": "2048",
}


def main() -> int:
    for cfg in CONFIGS:
        if not cfg.exists():
            print(f"缺少配置: {cfg}", file=sys.stderr)
            return 1
        lines = cfg.read_text().splitlines()
        keys = set(OPTS)
        out = []
        for line in lines:
            key = line.split("=", 1)[0].strip()
            if key.startswith("# CONFIG_"):
                key = key[2:].split()[0]
            if key in keys:
                continue
            out.append(line)
        out.append("")
        out.append("# ==== AX1800 Pro Transition 6.12.120 BTF/eBPF requirements ====")
        for k, v in OPTS.items():
            out.append(f"# {k} is not set" if v == "n" else f"{k}={v}")
        cfg.write_text("\n".join(out) + "\n")
        print(f"updated {cfg} (+{len(OPTS)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
