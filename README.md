# Attendance frontend

Angular UI for the attendance system, hosted as an **S3 static website**. It talks only to the
API Gateway (no direct AWS access from the browser):

| Feature | API |
|---|---|
| Sign in (password → second step) | `POST /auth/login`, `POST /auth/challenge`, `POST /auth/mfa/totp/setup`, `POST /auth/refresh`, `POST /auth/logout` |
| Mark attendance, history | `POST /attendance`, `GET /attendance/history` |

Second step: authenticator app (TOTP, with first-time QR setup) **or** a code emailed to the user.

## Run locally

```
npm ci
npm start          # http://localhost:4200; /api is proxied to the dev API (proxy.conf.json), so no CORS needed
npm test           # unit tests (vitest)
npm run build
```

The backends only allow the hosted S3 origin for CORS, so local runs go through the dev-server proxy
(`public/config.json` has `apiBaseUrl: "/api"`). CI replaces `config.json` on every deploy.

## Runtime config

`config.json` is loaded at startup, so **one build serves every environment**; CI overwrites it:

```json
{ "apiBaseUrl": "https://<api-id>.execute-api.ap-south-1.amazonaws.com/<stage>", "environment": "dev" }
```

## Deploy

Branches map to environments, like the backend: `dev` → dev, `prod` → prod.
Push to `dev` or `prod` and GitHub Actions (`.github/workflows/deploy.yml`) runs tests, builds,
writes `config.json` and syncs to S3 using an OIDC role (no stored AWS keys).

Each GitHub Environment (`dev`, `prod`) needs these variables:
`AWS_ROLE_ARN`, `AWS_REGION`, `S3_BUCKET`, `API_BASE_URL`.

One-time infrastructure per environment (bucket + deploy role): `infra/hosting.yaml`

```
aws cloudformation deploy --stack-name attendance-frontend-<env> --template-file infra/hosting.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Env=<env> GitHubRepo=<owner>/<repo> GitHubImmutableRepoPrefix=<repo:owner@id/repo@id>
```

The stack output `WebsiteUrl` is the origin that must be on the CORS allow-list of both the
auth API (`AllowedOrigin`) and the attendance backend (`AllowedOrigins`).

## Notes

- Routing uses the URL hash (`/#/history`), because S3 website hosting cannot rewrite URLs.
- The access token is kept in memory; only the refresh token is in `sessionStorage` (cleared when the tab closes).
- S3 website endpoints are **HTTP only**. Put CloudFront (HTTPS) in front before real use.
