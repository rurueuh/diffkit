# Docker

Run DiffKit on your own server without Cloudflare. The Worker runs on workerd
via Miniflare, and D1, KV and R2 are stored in `/data`.

## Build

```sh
docker build -f docker/Dockerfile -t diffkit .
```

## Run

Create the GitHub apps as described in the [README](../README.md#2-create-a-github-oauth-app),
using your own URL instead of `http://localhost:3000`.

Create a `diffkit.env` file:

```ini
BETTER_AUTH_URL=https://diffkit.example.com
BETTER_AUTH_SECRET=
GITHUB_OAUTH_CLIENT_ID=
GITHUB_OAUTH_CLIENT_SECRET=
GITHUB_APP_ID=
GITHUB_APP_SLUG=
GITHUB_APP_CLIENT_ID=
GITHUB_APP_CLIENT_SECRET=
GITHUB_APP_PRIVATE_KEY=
GITHUB_WEBHOOK_SECRET=
```

`GITHUB_APP_PRIVATE_KEY` must be on a single line, with `\n` in place of line breaks.

```sh
docker run -d --name diffkit -p 3000:3000 -v diffkit:/data --env-file diffkit.env diffkit
```

Serve it over HTTPS behind a reverse proxy. Migrations run on startup.

## Backup

Stop the container before copying the volume:

```sh
docker stop diffkit
docker run --rm -v diffkit:/data -v "$PWD":/backup busybox tar czf /backup/diffkit.tgz -C /data .
docker start diffkit
```

## Limitations

Comment media uploads are not supported, since they need a public R2 bucket.
