FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl unzip ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh -s -- -y \
 && pip install --no-cache-dir fastapi "uvicorn[standard]" "yt-dlp[default]" bgutil-ytdlp-pot-provider mutagen pyjwt
RUN pip install --no-cache-dir qrcode
COPY app /app
WORKDIR /app
ENV PYTHONUNBUFFERED=1 TZ=America/Chicago
CMD ["sh","-c","pip install -q -U 'yt-dlp[default]' bgutil-ytdlp-pot-provider >/dev/null 2>&1; umask 000; exec uvicorn app:app --host 0.0.0.0 --port 8104 --log-level warning --proxy-headers --forwarded-allow-ips='*'"]
