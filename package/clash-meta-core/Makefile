include $(TOPDIR)/rules.mk

PKG_NAME:=clash-meta-core
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)

include $(INCLUDE_DIR)/package.mk

define Package/clash-meta-core
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Mihomo (Clash Meta) arm64 core for OpenClash
  PKGARCH:=all
endef

define Package/clash-meta-core/description
  Preinstalled Mihomo (Clash Meta) core used by OpenClash. The core archive is
  fetched by the build workflow to $(DL_DIR)/clash-linux-arm64.tar.gz.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	tar -xzf $(DL_DIR)/clash-linux-arm64.tar.gz -C $(PKG_BUILD_DIR)
	chmod 0755 $(PKG_BUILD_DIR)/clash
endef

define Build/Compile
endef

define Package/clash-meta-core/install
	$(INSTALL_DIR) $(1)/etc/openclash/core
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/clash $(1)/etc/openclash/core/clash_meta
endef

$(eval $(call BuildPackage,clash-meta-core))
