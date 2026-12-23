# Lumie web app as a container (item 7): for local development against the
# Supabase local stack, and as a self-hosting option off Vercel.
#
# The build reads the catalogue to prerender pages, so it needs a reachable
# Supabase. The service role key is passed as a build secret (never a layer):
#   docker build --network host \
#     --build-arg NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000 \
#     --build-arg NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
#     --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
#     --secret id=service_role,env=SUPABASE_SERVICE_ROLE_KEY -t lumie .
# See docker-compose.yml and README ("Docker").

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# public/ may be empty (git keeps no empty folders); the run stage copies it.
RUN mkdir -p public
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    BUILD_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN --mount=type=secret,id=service_role,required=true \
    SUPABASE_SERVICE_ROLE_KEY="$(cat /run/secrets/service_role)" npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health/live" >/dev/null || exit 1
# Secrets (service role, Paystack, Resend, ...) come from the environment at run time.
CMD ["node", "server.js"]
