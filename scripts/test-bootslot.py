#!/usr/bin/env python3
"""回归测试 fwgpt bootslot：确认主/备 BOOTCONFIG 的 firmware 槽位同步切换。"""
import struct
import subprocess
import sys


def make_bootconfig(path):
    buf = bytearray(336)
    struct.pack_into("<III", buf, 0, 0xA3A2A1A0, 1, 4)
    for i, (name, val) in enumerate([
        (b"0:HLOS", 1), (b"rootfs", 1), (b"0:WIFIFW", 1), (b"0:BOOTCONFIG", 1),
    ]):
        buf[12 + i * 20:12 + i * 20 + 16] = name.ljust(16, b"\0")
        struct.pack_into("<I", buf, 12 + i * 20 + 16, val)
    struct.pack_into("<I", buf, 332, 0xB3B2B1B0)
    open(path, "wb").write(buf + b"\0" * 176)


def check(path):
    data = open(path, "rb").read()
    assert len(data) == 512, f"{path}: unexpected length {len(data)}"
    vals = {
        data[12 + i * 20:12 + i * 20 + 16].rstrip(b"\0"):
        struct.unpack_from("<I", data, 12 + i * 20 + 16)[0]
        for i in range(4)
    }
    assert vals[b"0:HLOS"] == 0 and vals[b"rootfs"] == 0 and vals[b"0:WIFIFW"] == 0 and vals[b"0:BOOTCONFIG"] == 1, vals
    print(f"OK bootslot test: {path}")


def main():
    if len(sys.argv) != 2:
        raise SystemExit(f"usage: {sys.argv[0]} <fwgpt-binary>")
    binary = sys.argv[1]
    main_path, backup_path = "/tmp/bc-main.bin", "/tmp/bc-backup.bin"
    make_bootconfig(main_path)
    make_bootconfig(backup_path)
    subprocess.run([binary, "bootslot", "0", main_path, backup_path], check=True)
    check(main_path)
    check(backup_path)


if __name__ == "__main__":
    main()
