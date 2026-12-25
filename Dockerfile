FROM node:22-alpine AS frontend

WORKDIR /app/web
COPY figures /app/figures
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY can_u_hear_me ./can_u_hear_me
COPY --from=frontend /app/web/dist ./web/dist

RUN mkdir -p /app/data && chmod 777 /app/data

ENV PORT=7860 \
    PYTHONUNBUFFERED=1 \
    CAN_U_HEAR_ME_DATA=/app/data \
    CAN_U_HEAR_ME_ALLOWED_HOSTS=* \
    CAN_U_HEAR_ME_ALLOWED_ORIGINS=https://ritabrata77777-pro2.hf.space,http://localhost:7860,http://127.0.0.1:7860

EXPOSE 7860

CMD ["uvicorn", "can_u_hear_me.api:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "1", "--no-access-log", "--proxy-headers", "--forwarded-allow-ips=*"]
