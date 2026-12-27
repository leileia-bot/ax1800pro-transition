#!/usr/bin/env python3
"""校验 fwgpt adjust 输出的主/备份 GPT：签名、CRC、LBA 与兼容/fnOS 布局边界。"""
import struct
import sys
import zlib

SECTOR = 512
P29_INDEX = 28
P30_INDEX = 29
P27_START = 6273024
P27_END = 8370175
P28_START = 8370176
P28_END = 14661631
P29_START = 14661632
P29_FNOS_END = 35633151
P30_START = 35633152


def u32(buf, off):
    return struct.unpack_from("<I", buf, off)[0]


def u64(buf, off):
    return struct.unpack_from("<Q", buf, off)[0]


def verify_header(hdr, lba, backup_lba, entries_lba, entries_crc, n_sectors):
    assert hdr[:8] == b"EFI PART", "missing EFI PART signature"
    hsize = u32(hdr, 12)
    assert 92 <= hsize <= SECTOR, f"bad header size: {hsize}"
    stored_crc = u32(hdr, 16)
    copy = bytearray(hdr[:hsize])
    copy[16:20] = b"\0\0\0\0"
    calc_crc = zlib.crc32(copy) & 0xFFFFFFFF
    assert calc_crc == stored_crc, f"header crc mismatch: {calc_crc:#x} != {stored_crc:#x}"
    assert u64(hdr, 24) == lba, f"current_lba {u64(hdr, 24)} != {lba}"
    assert u64(hdr, 32) == backup_lba, f"backup_lba {u64(hdr, 32)} != {backup_lba}"
    assert u64(hdr, 40) == 34, "first_usable_lba is not 34"
    assert u64(hdr, 48) == n_sectors - 34, "last_usable_lba mismatch"
    assert u64(hdr, 72) == entries_lba, "entries_lba mismatch"
    assert u32(hdr, 88) == entries_crc, "entries crc field mismatch"
    return u32(hdr, 80), u32(hdr, 84), hsize


def entry(entries, idx, size):
    e = entries[idx * size:(idx + 1) * size]
    return u64(e, 32), u64(e, 40), e[56:128].decode("utf-16le").rstrip("\0")


def template_has_p30(template):
    hdr = template[SECTOR:2 * SECTOR]
    num, size = u32(hdr, 80), u32(hdr, 84)
    entries = template[2 * SECTOR:2 * SECTOR + num * size]
    if num <= P30_INDEX:
        return False
    e = entries[P30_INDEX * size:(P30_INDEX + 1) * size]
    return any(e[:16])


def verify_entries(entries, num, size, crc, n_sectors, fnos_layout):
    entries_len = num * size
    calc_crc = zlib.crc32(entries[:entries_len]) & 0xFFFFFFFF
    assert calc_crc == crc, f"entries crc mismatch: {calc_crc:#x} != {crc:#x}"
    assert num > P29_INDEX and size == 128, "unsupported GPT entry geometry"
    p27 = entry(entries, 26, size)
    p28 = entry(entries, 27, size)
    p29 = entry(entries, 28, size)
    assert p27[:2] == (P27_START, P27_END), f"p27 range changed: {p27}"
    assert p27[2] == "rootfs_1", f"p27 name changed: {p27[2]}"
    assert p28[:2] == (P28_START, P28_END), f"p28 range changed: {p28}"
    assert p28[2] == "UserData", f"p28 name changed: {p28[2]}"
    assert p29[0] == P29_START, f"p29 start {p29[0]} != {P29_START}"
    if fnos_layout:
        assert num > P30_INDEX, "fnOS template missing p30"
        p30 = entry(entries, 29, size)
        assert p29[1] == P29_FNOS_END, f"fnOS p29 end {p29[1]} != {P29_FNOS_END}"
        assert p30[:2] == (P30_START, n_sectors - 34), f"p30 range {p30[:2]} != {(P30_START, n_sectors - 34)}"
        assert p30[2] == "fnos_data", f"p30 name changed: {p30[2]}"
        return {"p29_start": p29[0], "p29_end": p29[1], "p29_sectors": p29[1] - p29[0] + 1,
                "p30_start": p30[0], "p30_end": p30[1], "p30_sectors": p30[1] - p30[0] + 1}
    assert p29[1] == n_sectors - 34, f"p29 end {p29[1]} != {n_sectors - 34}"
    return {"p29_start": p29[0], "p29_end": p29[1], "p29_sectors": p29[1] - p29[0] + 1}


def parse_gpt_blob(data, n_sectors, main_entries, fnos_layout):
    assert data[:SECTOR] != b"\0" * SECTOR, "GPT blob is empty"
    hdr = data[SECTOR:2 * SECTOR]
    num, size, _ = verify_header(hdr, 1, n_sectors - 1, 2, u32(hdr, 88), n_sectors)
    entries = data[2 * SECTOR:2 * SECTOR + num * size]
    entries_crc = zlib.crc32(entries) & 0xFFFFFFFF
    verify_header(hdr, 1, n_sectors - 1, 2, entries_crc, n_sectors)
    info = verify_entries(entries, num, size, entries_crc, n_sectors, fnos_layout)
    if main_entries is not None:
        # p1..p28 不变；兼容布局 p29 起始不变，fnOS 布局 p29 整段不变
        keep = P29_INDEX * size
        assert entries[:keep] == main_entries[:keep], "p1..p28 changed"
        if fnos_layout:
            assert entries[P29_INDEX * size:(P29_INDEX + 1) * size] == \
                main_entries[P29_INDEX * size:(P29_INDEX + 1) * size], "fnOS p29 entry changed"
    return entries, info


def main():
    if len(sys.argv) != 5:
        raise SystemExit(f"usage: {sys.argv[0]} <template> <main> <backup> <total-sectors>")
    template_path, main_path, backup_path, n_str = sys.argv[1:]
    n = int(n_str)
    template = open(template_path, "rb").read()
    main_blob = open(main_path, "rb").read()
    backup_blob = open(backup_path, "rb").read()
    assert len(template) >= 34 * SECTOR, "template too small"
    assert len(main_blob) == 34 * SECTOR, f"main GPT size {len(main_blob)} != 34 sectors"
    assert len(backup_blob) == 33 * SECTOR, f"backup GPT size {len(backup_blob)} != 33 sectors"

    fnos_layout = template_has_p30(template)
    tpl_entries = template[2 * SECTOR:2 * SECTOR + 128 * 128]
    main_entries, info = parse_gpt_blob(main_blob, n, tpl_entries, fnos_layout)

    b_hdr = backup_blob[(33 - 1) * SECTOR:33 * SECTOR]
    b_num, b_size, _ = verify_header(b_hdr, n - 1, 1, n - 33, u32(b_hdr, 88), n)
    b_entries = backup_blob[:b_num * b_size]
    b_crc = zlib.crc32(b_entries) & 0xFFFFFFFF
    verify_header(b_hdr, n - 1, 1, n - 33, b_crc, n)
    assert b_entries == main_entries, "backup entries differ from main entries"
    verify_entries(b_entries, b_num, b_size, b_crc, n, fnos_layout)

    if fnos_layout:
        print(f"OK fnos_layout sectors={n} p29_start={info['p29_start']} p29_end={info['p29_end']} "
              f"p29_sectors={info['p29_sectors']} p30_start={info['p30_start']} p30_end={info['p30_end']} "
              f"p30_sectors={info['p30_sectors']} crc={b_crc:#010x}")
    else:
        print(f"OK legacy_layout sectors={n} p29_start={info['p29_start']} p29_end={info['p29_end']} "
              f"p29_sectors={info['p29_sectors']} crc={b_crc:#010x}")


if __name__ == "__main__":
    main()
