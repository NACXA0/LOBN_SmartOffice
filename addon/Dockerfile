ARG BUILD_FROM=ghcr.io/home-assistant/amd64-base-python:3.12-alpine3.20

# —— 工作台（Vite）——
FROM node:22-alpine AS webui
WORKDIR /src/web
COPY web/package.json web/package-lock.json* ./
RUN npm install --no-fund --no-audit
COPY web/ ./
RUN npm run build

# —— Add-on runtime ——
FROM ${BUILD_FROM}
WORKDIR /app

# Alpine: 用系统 OpenCV，避免 pip 源码编译（无 Ninja / 超长构建）
RUN apk add --no-cache py3-opencv \
  && ln -sf /usr/lib/python3.*/site-packages/cv2 /usr/lib/python3.*/site-packages/cv2 2>/dev/null || true

COPY requirements.txt .
# 去掉 opencv-python-headless（已由 apk 提供 cv2）
RUN grep -viE '^opencv-python' requirements.txt > /tmp/req.txt \
  && pip3 install --no-cache-dir -r /tmp/req.txt \
  && rm -f /tmp/req.txt

COPY app ./app
COPY --from=webui /src/app/webui ./app/webui
COPY run.sh /
RUN chmod a+x /run.sh

CMD [ "/run.sh" ]
