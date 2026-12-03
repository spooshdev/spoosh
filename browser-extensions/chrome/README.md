# Spoosh DevTools Extension

Chrome DevTools extension for debugging Spoosh applications.

## Features

- Request/response inspection
- Plugin step tracing
- Cache state viewer
- SSE subscription monitoring
- Import/export traces

## Development

```bash
pnpm dev     # Build with watch
pnpm build   # Production build
```

## Installation

1. Run `pnpm build`
2. Open `chrome://extensions`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the `dist` folder

## Usage

1. Add `devtool()` plugin to your Spoosh client
2. Open Chrome DevTools
3. Navigate to "Spoosh" panel

## Release

Releases are automated by [`.github/workflows/release-chrome-extension.yml`](../../.github/workflows/release-chrome-extension.yml).

To release a new version:

1. Bump `version` in both `manifest.json` and `package.json` (they must match), and add a `CHANGELOG.md` entry.
2. Push to `main`.

The workflow then:

1. Skips if the tag `chrome-devtools@<version>` already exists.
2. Builds, lints and typechecks the extension, then zips `dist/` (the zip is also kept as a workflow artifact).
3. Uploads the zip to the Chrome Web Store (API v2) and submits it for review. If this version is already published or in review, it skips this step.
4. Pushes the tag `chrome-devtools@<version>`.

The store publishes the version on its own after review passes. You can also run the workflow by hand from the Actions tab (`workflow_dispatch`).

### One-time setup

The workflow needs these repository secrets (or secrets of the `chrome-web-store` environment):

| Secret              | Where to get it                                               |
| ------------------- | ------------------------------------------------------------- |
| `CWS_PUBLISHER_ID`  | Chrome Web Store Developer Dashboard > Publisher > Settings   |
| `CWS_CLIENT_ID`     | Google Cloud OAuth client (see below)                         |
| `CWS_CLIENT_SECRET` | Google Cloud OAuth client (see below)                         |
| `CWS_REFRESH_TOKEN` | OAuth Playground, signed in as the account that owns the item |

Steps to get the OAuth values (from the [Chrome Web Store API guide](https://developer.chrome.com/docs/webstore/using-api)):

1. In Google Cloud, enable the **Chrome Web Store API**.
2. Set up the OAuth consent screen with user type **External**, then set its publishing status to **In production**. If it stays in **Testing**, Google expires the refresh token after 7 days and releases start failing.
3. Create an OAuth client of type **Web application** with `https://developers.google.com/oauthplayground` as an authorized redirect URI.
4. In the [OAuth Playground](https://developers.google.com/oauthplayground), open the settings, turn on **Use your own OAuth credentials**, and enter the client ID and secret.
5. Authorize the scope `https://www.googleapis.com/auth/chromewebstore` with the Google account that owns the extension, then click **Exchange authorization code for tokens** and copy the refresh token.

### Keepalive

Google drops a refresh token that is not used for 6 months. [`.github/workflows/chrome-web-store-keepalive.yml`](../../.github/workflows/chrome-web-store-keepalive.yml) runs on the 1st of every month and only checks the credentials and reads the item status (no upload, no publish), so the token stays active between releases.

Run it by hand from the Actions tab to test the secrets before the first release. If it fails with `invalid_grant`, get a new refresh token from the OAuth Playground and update `CWS_REFRESH_TOKEN`.
