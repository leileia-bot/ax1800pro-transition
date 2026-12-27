/*
 * fwgpt - AX1800 Pro GPT capacity helper
 *
 * Usage: fwgpt adjust <template-main-gpt.bin> <total-sectors> <out-main.bin> <out-backup.bin>
 *
 * Reads the fixed p1..p28 entries from templates and auto-detects the layout:
 *   - transition template (no p30): p29 grows to fill last usable LBA (N - 34)
 *   - fnOS template (p30 present): p29 stays fixed (10 GiB), p30 fills N - 34
 * Writes a checksum-correct primary GPT (34 sectors) and backup GPT
 * (33 sectors: entries at N-33, header at N-1).
 */
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define SECTOR_SIZE 512U
#define MAIN_GPT_SECTORS 34U
#define BACKUP_GPT_SECTORS 33U
#define ENTRY_INDEX_P29 28
#define ENTRY_INDEX_P30 29
#define RESERVED_TAIL_SECTORS 34ULL /* backup entries (N-33..N-2) + header (N-1) */

#define BOOTCONFIG_PART_MAIN "/dev/mmcblk0p2"
#define BOOTCONFIG_PART_BACKUP "/dev/mmcblk0p3"
#define BOOTCONFIG_PART_SIZE 336U
#define BOOTCONFIG_ENTRY_MAX 16U
#define BOOTCONFIG_ENTRY_SIZE 20U
#define BOOTCONFIG_ENTRIES_OFFSET 12U
#define BOOTCONFIG_END_OFFSET (BOOTCONFIG_ENTRIES_OFFSET + BOOTCONFIG_ENTRY_MAX * BOOTCONFIG_ENTRY_SIZE)
#define BOOTCONFIG_MAGIC_START 0xA3A2A1A0U
#define BOOTCONFIG_MAGIC_START_TRYMODE 0xA3A2A1A1U
#define BOOTCONFIG_MAGIC_END 0xB3B2B1B0U

static uint32_t rd32(const unsigned char *p)
{
	return (uint32_t)p[0] | ((uint32_t)p[1] << 8) |
	       ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static uint64_t rd64(const unsigned char *p)
{
	return (uint64_t)rd32(p) | ((uint64_t)rd32(p + 4) << 32);
}

static void wr32(unsigned char *p, uint32_t v)
{
	p[0] = (unsigned char)(v & 0xff);
	p[1] = (unsigned char)((v >> 8) & 0xff);
	p[2] = (unsigned char)((v >> 16) & 0xff);
	p[3] = (unsigned char)((v >> 24) & 0xff);
}

static void wr64(unsigned char *p, uint64_t v)
{
	wr32(p, (uint32_t)(v & 0xffffffffULL));
	wr32(p + 4, (uint32_t)(v >> 32));
}

static uint32_t crc32_update(uint32_t crc, const unsigned char *buf, size_t len)
{
	static uint32_t table[256];
	static int table_ready;
	size_t i;

	if (!table_ready) {
		uint32_t c;
		int n;
		for (n = 0; n < 256; n++) {
			c = (uint32_t)n;
			for (i = 0; i < 8; i++)
				c = (c & 1) ? (0xedb88320U ^ (c >> 1)) : (c >> 1);
			table[n] = c;
		}
		table_ready = 1;
	}

	crc = ~crc;
	for (i = 0; i < len; i++)
		crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >> 8);
	return ~crc;
}

static unsigned char *read_file(const char *path, size_t *out_len)
{
	FILE *f = fopen(path, "rb");
	unsigned char *buf;
	long sz;

	if (!f) {
		fprintf(stderr, "fwgpt: cannot open %s: %s\n", path, strerror(errno));
		return NULL;
	}
	if (fseek(f, 0, SEEK_END) != 0) {
		fprintf(stderr, "fwgpt: cannot seek %s: %s\n", path, strerror(errno));
		fclose(f);
		return NULL;
	}
	sz = ftell(f);
	if (sz < 1024) {
		fprintf(stderr, "fwgpt: template too small: %s\n", path);
		fclose(f);
		return NULL;
	}
	if (fseek(f, 0, SEEK_SET) != 0) {
		fprintf(stderr, "fwgpt: cannot rewind %s: %s\n", path, strerror(errno));
		fclose(f);
		return NULL;
	}
	buf = malloc((size_t)sz);
	if (!buf) {
		fprintf(stderr, "fwgpt: out of memory\n");
		fclose(f);
		return NULL;
	}
	if (fread(buf, 1, (size_t)sz, f) != (size_t)sz) {
		fprintf(stderr, "fwgpt: cannot read %s\n", path);
		free(buf);
		fclose(f);
		return NULL;
	}
	fclose(f);
	*out_len = (size_t)sz;
	return buf;
}

static int write_file(const char *path, const unsigned char *buf, size_t len)
{
	FILE *f = fopen(path, "wb");
	if (!f) {
		fprintf(stderr, "fwgpt: cannot create %s: %s\n", path, strerror(errno));
		return -1;
	}
	if (fwrite(buf, 1, len, f) != len || fclose(f) != 0) {
		fprintf(stderr, "fwgpt: cannot write %s: %s\n", path, strerror(errno));
		return -1;
	}
	return 0;
}

static void set_header(unsigned char *hdr, uint64_t current_lba, uint64_t backup_lba,
		       uint64_t first_usable, uint64_t last_usable,
		       uint64_t entry_lba, uint32_t entries_crc, uint32_t header_size)
{
	memcpy(hdr, "EFI PART", 8);
	wr32(hdr + 16, 0); /* header crc32 placeholder */
	wr64(hdr + 24, current_lba);
	wr64(hdr + 32, backup_lba);
	wr64(hdr + 40, first_usable);
	wr64(hdr + 48, last_usable);
	wr64(hdr + 72, entry_lba);
	wr32(hdr + 88, entries_crc);
	wr32(hdr + 16, crc32_update(0, hdr, header_size));
}

static int adjust(const char *template_path, uint64_t total_sectors,
		  const char *out_main, const char *out_backup)
{
	size_t tlen = 0, entries_len;
	unsigned char *tmpl = NULL, *main_buf = NULL, *back_buf = NULL;
	const unsigned char *tmpl_hdr, *tmpl_entries;
	unsigned char *hdr, *entries, *entry29, *entry30 = NULL;
	uint64_t first_usable, last_usable, p29_start, p29_last, p29_tmpl_last;
	uint64_t p30_start = 0, p30_last = 0;
	uint32_t num_entries, entry_size, entries_crc, header_size;
	int has_p30 = 0;
	int ret = -1;

	tmpl = read_file(template_path, &tlen);
	if (!tmpl)
		goto out;
	if (tlen < MAIN_GPT_SECTORS * SECTOR_SIZE) {
		fprintf(stderr, "fwgpt: template must be at least %u bytes\n", MAIN_GPT_SECTORS * SECTOR_SIZE);
		goto out;
	}
	tmpl_hdr = tmpl + SECTOR_SIZE;
	if (memcmp(tmpl_hdr, "EFI PART", 8) != 0) {
		fprintf(stderr, "fwgpt: template GPT signature missing\n");
		goto out;
	}
	header_size = rd32(tmpl_hdr + 12);
	num_entries = rd32(tmpl_hdr + 80);
	entry_size = rd32(tmpl_hdr + 84);
	first_usable = rd64(tmpl_hdr + 40);
	if (header_size < 92 || header_size > SECTOR_SIZE ||
	    entry_size != 128 || num_entries <= ENTRY_INDEX_P29 || num_entries > 128) {
		fprintf(stderr, "fwgpt: unsupported GPT template geometry\n");
		goto out;
	}
	entries_len = (size_t)num_entries * entry_size;
	if (entries_len > (MAIN_GPT_SECTORS - 2) * SECTOR_SIZE) {
		fprintf(stderr, "fwgpt: GPT entries do not fit in template\n");
		goto out;
	}
	tmpl_entries = tmpl + 2 * SECTOR_SIZE;
	if (tlen < 2 * SECTOR_SIZE + entries_len) {
		fprintf(stderr, "fwgpt: template truncated\n");
		goto out;
	}
	entry29 = (unsigned char *)tmpl_entries + ENTRY_INDEX_P29 * entry_size;
	{
		int i, nz = 0;
		for (i = 0; i < 16; i++)
			nz |= entry29[i];
		if (!nz) {
			fprintf(stderr, "fwgpt: template p29 entry is empty\n");
			goto out;
		}
	}
	p29_start = rd64(entry29 + 32);
	p29_tmpl_last = rd64(entry29 + 40);
	if (num_entries > ENTRY_INDEX_P30) {
		entry30 = (unsigned char *)tmpl_entries + ENTRY_INDEX_P30 * entry_size;
		int i, nz = 0;
		for (i = 0; i < 16; i++)
			nz |= entry30[i];
		if (nz)
			has_p30 = 1;
	}
	last_usable = total_sectors - RESERVED_TAIL_SECTORS;
	if (has_p30) {
		p30_start = rd64(entry30 + 32);
		if (p29_tmpl_last < p29_start || p30_start != p29_tmpl_last + 1) {
			fprintf(stderr, "fwgpt: invalid template p29/p30 geometry p29=%llu..%llu p30_start=%llu\n",
				(unsigned long long)p29_start, (unsigned long long)p29_tmpl_last,
				(unsigned long long)p30_start);
			goto out;
		}
		if (total_sectors <= RESERVED_TAIL_SECTORS + p30_start + 2048) {
			fprintf(stderr, "fwgpt: eMMC too small for fnOS p29/p30 layout (%llu sectors)\n",
				(unsigned long long)total_sectors);
			goto out;
		}
		/* fnOS layout: p29 keeps fixed template size, p30 absorbs the rest */
		p29_last = p29_tmpl_last;
		p30_last = last_usable;
	} else {
		if (total_sectors <= RESERVED_TAIL_SECTORS + p29_start + 2048) {
			fprintf(stderr, "fwgpt: eMMC too small for p28/p29 layout (%llu sectors)\n",
				(unsigned long long)total_sectors);
			goto out;
		}
		/* transition layout: p29 absorbs the rest */
		p29_last = last_usable;
	}

	main_buf = calloc(1, MAIN_GPT_SECTORS * SECTOR_SIZE);
	back_buf = calloc(1, BACKUP_GPT_SECTORS * SECTOR_SIZE);
	if (!main_buf || !back_buf) {
		fprintf(stderr, "fwgpt: out of memory\n");
		goto out;
	}

	/* main: protective MBR at LBA0, GPT header at LBA1, entries at LBA2 */
	memcpy(main_buf, tmpl, SECTOR_SIZE);
	/* 同步保护性 MBR 的扇区数，避免 64G/128G 仍写死 256G 容量 */
	{
		uint64_t mbr_sectors = total_sectors - 1;
		if (mbr_sectors > 0xffffffffULL)
			mbr_sectors = 0xffffffffULL;
		wr32(main_buf + 446 + 12, (uint32_t)mbr_sectors);
	}
	hdr = main_buf + SECTOR_SIZE;
	memcpy(hdr, tmpl_hdr, header_size);
	entries = main_buf + 2 * SECTOR_SIZE;
	memcpy(entries, tmpl_entries, entries_len);
	wr64(entries + ENTRY_INDEX_P29 * entry_size + 40, p29_last);
	if (has_p30) {
		wr64(entries + ENTRY_INDEX_P30 * entry_size + 32, p30_start);
		wr64(entries + ENTRY_INDEX_P30 * entry_size + 40, p30_last);
	}

	entries_crc = crc32_update(0, entries, entries_len);
	set_header(hdr, 1, total_sectors - 1, first_usable, last_usable,
		   2, entries_crc, header_size);

	/* backup: entries at N-33, backup header at N-1, zero padding between */
	memcpy(back_buf, entries, entries_len);
	hdr = back_buf + (BACKUP_GPT_SECTORS - 1) * SECTOR_SIZE;
	memcpy(hdr, main_buf + SECTOR_SIZE, header_size);
	set_header(hdr, total_sectors - 1, 1, first_usable, last_usable,
		   total_sectors - BACKUP_GPT_SECTORS, entries_crc, header_size);

	if (write_file(out_main, main_buf, MAIN_GPT_SECTORS * SECTOR_SIZE) != 0 ||
	    write_file(out_backup, back_buf, BACKUP_GPT_SECTORS * SECTOR_SIZE) != 0)
		goto out;

	if (has_p30) {
		printf("p29_start=%llu p29_last=%llu p29_sectors=%llu p30_start=%llu p30_last=%llu p30_sectors=%llu\n",
		       (unsigned long long)p29_start,
		       (unsigned long long)p29_last,
		       (unsigned long long)(p29_last - p29_start + 1),
		       (unsigned long long)p30_start,
		       (unsigned long long)p30_last,
		       (unsigned long long)(p30_last - p30_start + 1));
	} else {
		printf("p29_start=%llu p29_last=%llu p29_sectors=%llu\n",
		       (unsigned long long)p29_start,
		       (unsigned long long)p29_last,
		       (unsigned long long)(p29_last - p29_start + 1));
	}
	ret = 0;
out:
	free(tmpl);
	free(main_buf);
	free(back_buf);
	return ret;
}


static int read_partition(const char *path, unsigned char *buf, size_t len)
{
	int fd = open(path, O_RDONLY);
	ssize_t n;

	if (fd < 0) {
		fprintf(stderr, "fwgpt: cannot open %s: %s\n", path, strerror(errno));
		return -1;
	}
	n = pread(fd, buf, len, 0);
	if (n != (ssize_t)len) {
		fprintf(stderr, "fwgpt: cannot read %s: %s\n", path,
			n < 0 ? strerror(errno) : "short read");
		close(fd);
		return -1;
	}
	close(fd);
	return 0;
}

static int write_partition(const char *path, const unsigned char *buf, size_t len)
{
	int fd = open(path, O_WRONLY | O_SYNC);
	ssize_t n;

	if (fd < 0) {
		fprintf(stderr, "fwgpt: cannot open %s: %s\n", path, strerror(errno));
		return -1;
	}
	n = pwrite(fd, buf, len, 0);
	if (n != (ssize_t)len) {
		fprintf(stderr, "fwgpt: cannot write %s: %s\n", path,
			n < 0 ? strerror(errno) : "short write");
		close(fd);
		return -1;
	}
	fsync(fd);
	close(fd);
	return 0;
}

static int bootconfig_valid(const unsigned char *buf)
{
	uint32_t magic = rd32(buf);
	uint32_t num = rd32(buf + 8);

	return (magic == BOOTCONFIG_MAGIC_START || magic == BOOTCONFIG_MAGIC_START_TRYMODE) &&
	       rd32(buf + BOOTCONFIG_END_OFFSET) == BOOTCONFIG_MAGIC_END &&
	       num > 0 && num <= BOOTCONFIG_ENTRY_MAX;
}

static void bootconfig_init_default(unsigned char *buf)
{
	memset(buf, 0, BOOTCONFIG_PART_SIZE);
	wr32(buf, BOOTCONFIG_MAGIC_START);
	wr32(buf + BOOTCONFIG_END_OFFSET, BOOTCONFIG_MAGIC_END);
}

static int bootconfig_add_or_set(unsigned char *buf, const char *name,
				 uint32_t value, int *added)
{
	uint32_t num = rd32(buf + 8);
	uint32_t i;

	for (i = 0; i < num && i < BOOTCONFIG_ENTRY_MAX; i++) {
		unsigned char *ent = buf + BOOTCONFIG_ENTRIES_OFFSET + i * BOOTCONFIG_ENTRY_SIZE;

		if (strncmp((const char *)ent, name, 16) == 0) {
			wr32(ent + 16, value);
			return 0;
		}
	}
	if (num >= BOOTCONFIG_ENTRY_MAX)
		return -1;
	memset(buf + BOOTCONFIG_ENTRIES_OFFSET +
	       num * BOOTCONFIG_ENTRY_SIZE, 0, BOOTCONFIG_ENTRY_SIZE);
	strncpy((char *)buf + BOOTCONFIG_ENTRIES_OFFSET +
		num * BOOTCONFIG_ENTRY_SIZE, name, 15);
	wr32(buf + BOOTCONFIG_ENTRIES_OFFSET +
	     num * BOOTCONFIG_ENTRY_SIZE + 16, value);
	wr32(buf + 8, num + 1);
	(*added)++;
	return 0;
}

static int bootslot(const char *slot_arg, const char *main_dev, const char *backup_dev)
{
	static const char *fw_parts[] = { "0:HLOS", "rootfs", "0:WIFIFW" };
	unsigned char buf[BOOTCONFIG_PART_SIZE];
	uint32_t value;
	int added = 0;
	char *endp;

	errno = 0;
	value = (uint32_t)strtoul(slot_arg, &endp, 10);
	if (errno != 0 || !endp || *endp != '\0' || value > 1) {
		fprintf(stderr, "fwgpt: slot must be 0 or 1: %s\n", slot_arg);
		return 2;
	}

	if (read_partition(main_dev, buf, sizeof(buf)) != 0 ||
	    !bootconfig_valid(buf)) {
		fprintf(stderr, "fwgpt: invalid bootconfig in %s, trying backup %s\n",
			main_dev, backup_dev);
		if (read_partition(backup_dev, buf, sizeof(buf)) != 0 ||
		    !bootconfig_valid(buf)) {
			fprintf(stderr, "fwgpt: backup bootconfig invalid, initializing defaults\n");
			bootconfig_init_default(buf);
		}
	}

	for (uint32_t j = 0; j < sizeof(fw_parts) / sizeof(fw_parts[0]); j++) {
		if (bootconfig_add_or_set(buf, fw_parts[j], value, &added) != 0) {
			fprintf(stderr, "fwgpt: bootconfig is full, cannot add %s\n",
				fw_parts[j]);
			return 1;
		}
	}
	if (!bootconfig_valid(buf)) {
		fprintf(stderr, "fwgpt: bootconfig verification failed\n");
		return 1;
	}

	if (write_partition(main_dev, buf, sizeof(buf)) != 0 ||
	    write_partition(backup_dev, buf, sizeof(buf)) != 0)
		return 1;

	printf("bootslot=%u matched=3 added=%d main=%s backup=%s\n",
	       value, added, main_dev, backup_dev);
	return 0;
}

int main(int argc, char **argv)
{
	unsigned long long total;
	char *endp;

	if (argc >= 3 && strcmp(argv[1], "bootslot") == 0) {
		const char *main_dev = argc > 3 ? argv[3] : BOOTCONFIG_PART_MAIN;
		const char *backup_dev = argc > 4 ? argv[4] : BOOTCONFIG_PART_BACKUP;

		if (argc > 5) {
			fprintf(stderr, "usage: %s bootslot <0|1> [main-dev] [backup-dev]\n", argv[0]);
			return 2;
		}
		return bootslot(argv[2], main_dev, backup_dev);
	}
	if (argc != 6 || strcmp(argv[1], "adjust") != 0) {
		fprintf(stderr, "usage: %s adjust <template.bin> <total-sectors> <out-main.bin> <out-backup.bin>\n", argv[0]);
		fprintf(stderr, "       %s bootslot <0|1> [main-dev] [backup-dev]\n", argv[0]);
		return 2;
	}
	errno = 0;
	total = strtoull(argv[3], &endp, 10);
	if (errno != 0 || !endp || *endp != '\0' || total == 0) {
		fprintf(stderr, "fwgpt: invalid total sectors: %s\n", argv[3]);
		return 2;
	}
	return adjust(argv[2], (uint64_t)total, argv[4], argv[5]) == 0 ? 0 : 1;
}
