# EDITORA AI — RunPod Serverless GPU ishchisi.
# Build konteksti: loyiha ildizi (Dockerfile yo'li: tools/runpod/Dockerfile).
FROM nvidia/cuda:12.4.1-runtime-ubuntu22.04

ARG BLENDER_VERSION=5.3.0
ARG BLENDER_MINOR=5.3

RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-pip xz-utils ca-certificates curl \
      libxi6 libxxf86vm1 libxfixes3 libxrender1 libxext6 libx11-6 libsm6 libxkbcommon0 libgl1 libegl1 libglu1-mesa \
    && rm -rf /var/lib/apt/lists/*

# Blender rasmiy saytdan (xuddi shu versiya bu kompyuterda sinalgan)
RUN curl -fsSL "https://download.blender.org/release/Blender${BLENDER_MINOR}/blender-${BLENDER_VERSION}-linux-x64.tar.xz" \
      | tar -xJ -C /opt \
    && mv /opt/blender-${BLENDER_VERSION}-linux-x64 /opt/blender

RUN pip3 install --no-cache-dir runpod

COPY tools/runpod/handler.py /app/handler.py
COPY tools/blender/render_scene.py /app/render_scene.py

CMD ["python3", "-u", "/app/handler.py"]
