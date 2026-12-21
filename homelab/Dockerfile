FROM node:24-bookworm-slim
LABEL org.opencontainers.image.source="https://github.com/rdehne1607/dashy" \
      org.opencontainers.image.title="Dashy with Keycloak, SCIM and Valkey"
WORKDIR /app
ENV NODE_ENV=production
COPY node_modules ./node_modules
COPY dist ./dist
COPY homelab ./homelab
COPY src/utils/config/ConfigSchema.json ./src/utils/config/ConfigSchema.json
COPY package.json LICENSE ./
USER 1000:1000
EXPOSE 3000
CMD ["node","homelab/web.mjs"]
