#!/bin/sh
# 在 HAOS [core-ssh] 提示符下整段粘贴执行：
set -e
cd /tmp
curl -fsSL -o smartoffice-haos.tgz http://192.168.73.1:8765/smartoffice-haos.tgz
rm -rf /tmp/haos_smartoffice_pack
mkdir -p /tmp/haos_smartoffice_pack
tar -xzf smartoffice-haos.tgz -C /tmp/haos_smartoffice_pack
set -a
# shellcheck disable=SC1091
. /tmp/haos_smartoffice_pack/cloud.env
set +a
bash /tmp/haos_smartoffice_pack/install_on_haos.sh
