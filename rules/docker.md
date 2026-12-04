---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/Dockerfile*"
  - "**/docker-compose*"
  - "**/k8s/**"
  - "**/*.k8s.yaml"
---

# Docker & Container Standards

## Dockerfile Best Practices

- Always use multi-stage builds for production images — separate build stage from runtime stage.
- Pin base image versions exactly: `node:22.4.0-alpine3.20` not `node:latest` or `node:22-alpine`.
- Use Alpine or Distroless as the runtime base — not full Debian/Ubuntu (unnecessary attack surface and image size).
- Run as a non-root user in the final stage:
  ```dockerfile
  RUN addgroup -S appgroup && adduser -S appuser -G appgroup
  USER appuser
  ```
- Copy only what's needed into the final stage — never copy the entire build context.
- Order Dockerfile instructions from least-changing to most-changing to maximize layer cache hits:
  1. Base image
  2. Install system dependencies
  3. Copy package manifest (package.json, go.mod, requirements.txt)
  4. Install app dependencies
  5. Copy application code
  6. Build
- Use `.dockerignore` — exclude: `node_modules`, `.git`, `.env`, `*.log`, `dist`, test files.
- Set `WORKDIR` explicitly — never rely on the default working directory.

## Multi-Stage Build Pattern (Node.js)

```dockerfile
FROM node:22.4.0-alpine3.20 AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build

FROM node:22.4.0-alpine3.20 AS runtime
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=builder --chown=app:app /app/dist ./dist
COPY --from=builder --chown=app:app /app/node_modules ./node_modules
USER app
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

## Environment Configuration

- Never bake secrets into images — pass via environment variables at runtime.
- Use `ENV` only for non-sensitive defaults (port, log level). Never for secrets.
- Validate required env vars at container startup — fail fast with a clear error, not a silent crash.
- Use secrets management (Docker secrets, K8s secrets, AWS Secrets Manager) — not `.env` files mounted into prod containers.

## Image Tagging & Registry

- Tag every image with the Git SHA: `registry/app:sha-abc1234`.
- Also tag with branch/environment: `registry/app:main`, `registry/app:prod`.
- Never rely on `latest` in production — always pin to a SHA tag in deployment manifests.
- Scan every image before pushing: `trivy image --exit-code 1 --severity HIGH,CRITICAL myapp:tag`.
- Keep production images lean: target < 200MB. Anything over 500MB needs justification.

## Docker Compose (development only)

- `docker-compose.yml` is for local development only — never use Compose for production.
- Use `docker-compose.override.yml` for developer-specific overrides — commit base, gitignore override.
- Always define `healthcheck` for dependent services (DB, cache) so app containers wait for readiness.
- Mount source code as volumes in dev compose — not baked into the image. This enables hot reload.
- Name all networks and volumes explicitly — not auto-generated names (hard to debug).

## Kubernetes (when deploying to K8s)

- Always set `resources.requests` and `resources.limits` on every container — unset limits cause node starvation.
- Set `livenessProbe` and `readinessProbe` on every deployment — without them K8s can't detect unhealthy pods.
- Use `Deployment` for stateless apps, `StatefulSet` for stateful (databases, queues).
- Never store state in a pod — pods are ephemeral. Use PersistentVolumeClaims or external storage.
- Use `ConfigMap` for non-sensitive config, `Secret` for sensitive values — never hardcode either.
- Use `HorizontalPodAutoscaler` for production workloads that need to scale.
- Set `podDisruptionBudget` on critical services — ensures availability during rolling updates.
- Namespace everything — don't deploy to `default`. Use `staging` and `production` namespaces at minimum.

## Security

- Never run containers with `--privileged` unless absolutely required (and document why).
- Set `securityContext` on pods: `runAsNonRoot: true`, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`.
- Scan images in CI before pushing to registry (Trivy, Grype, Snyk).
- Keep base images updated — rebuild monthly or on CVE disclosure, not just when changing app code.
- Use network policies in K8s to restrict inter-pod communication to only what's needed.

## Health Checks

- Every service must expose `GET /health` returning `200 OK` when healthy, `503` when not.
- Health endpoint must check: DB connectivity, cache connectivity, any critical external dependency.
- Health endpoint must NOT require auth — it's checked by load balancers and orchestrators.
- Distinguish liveness (is the process alive?) from readiness (is it ready for traffic?).
