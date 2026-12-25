#
# Bootdeck — recovery / second-stage bootloader LuCI theme for AX1800 Pro
#
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-theme-bootdeck
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=Bootdeck Recovery Theme
LUCI_DESCRIPTION:=A recovery-console LuCI theme for AX1800 Pro: dark bootloader-style shell, mobile drawer and bottom quick actions, live boot-slot chip, and a deck layout for the transition firmware installer.
LUCI_DEPENDS:=+luci-base
LUCI_MAINTAINER:=leileia-bot

# Modern CSS custom properties / color-mix are kept as written.
LUCI_MINIFY_CSS:=0

define Package/luci-theme-bootdeck/postrm
#!/bin/sh
[ "$${1:-}" != upgrade ] && [ "$${PKG_UPGRADE:-}" != 1 ] || exit 0
[ -n "$${IPKG_INSTROOT}" ] || {
	if [ "$$(uci -q get luci.main.mediaurlbase)" = "/luci-static/bootdeck" ]; then
		alt="$$(uci -q get luci.themes.Bootstrap)"
		[ -n "$$alt" ] || alt="/luci-static/bootstrap"
		uci -q set luci.main.mediaurlbase="$$alt"
	fi
	uci -q delete luci.themes.Bootdeck
	uci -q commit luci
}
exit 0
endef

# Local package lives outside the LuCI tree; use the feed's luci.mk when present.
include $(if $(wildcard $(CURDIR)/../../luci.mk),$(CURDIR)/../../luci.mk,$(TOPDIR)/feeds/luci/luci.mk)

# call BuildPackage - OpenWrt buildroot signature
