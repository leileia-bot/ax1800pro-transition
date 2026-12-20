include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-fwinstaller
PKG_VERSION:=1.2.1
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0

LUCI_TITLE:=AX1800 Pro Transition Firmware Installer
LUCI_DESCRIPTION:=GPT and firmware installer for AX1800 Pro transition firmware (iNextOS/fnOS)
LUCI_DEPENDS:=+luci-base +curl +ca-bundle +xz-utils +xz +e2fsprogs +blkid +kmod-fs-ext4
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
