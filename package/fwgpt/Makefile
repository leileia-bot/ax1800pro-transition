include $(TOPDIR)/rules.mk

PKG_NAME:=fwgpt
PKG_VERSION:=1.0
PKG_RELEASE:=1
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_VERSION)

include $(INCLUDE_DIR)/package.mk

define Package/fwgpt
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=AX1800 Pro GPT capacity helper
endef

define Package/fwgpt/description
  Resize the AX1800 Pro iNextOS/IMWrt p29 partition to the actual eMMC size and emit valid primary/backup GPT.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./src/* $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(TARGET_CC) $(TARGET_CFLAGS) -Os -s -o $(PKG_BUILD_DIR)/fwgpt $(PKG_BUILD_DIR)/fwgpt.c
endef

define Package/fwgpt/install
	$(INSTALL_DIR) $(1)/usr/sbin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/fwgpt $(1)/usr/sbin/fwgpt
endef

$(eval $(call BuildPackage,fwgpt))
