include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-fwinstaller
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0

LUCI_TITLE:=AX1800 Pro Firmware Installer
LUCI_DESCRIPTION:=Download and flash iNextOS or fnOS GitHub Releases to p16/p28 from LuCI (transition firmware only).
LUCI_DEPENDS:=+luci-base +curl +ca-bundle +xz-utils +xz
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature