# @spoosh/devtool

Visual debugging panel for Spoosh. See every request, plugin step, and cached state in your browser's DevTools.

## Installation

### 1. Install the Chrome Extension

Install the [Spoosh DevTools extension](https://chromewebstore.google.com/detail/spoosh-devtools/mcjbgbkoieeebhflnehdbfkidlpkjdhi) from the Chrome Web Store.

### 2. Install the npm package

```bash
npm install @spoosh/devtool
```

## Usage

```typescript
import { Spoosh } from "@spoosh/core";
import { devtool } from "@spoosh/devtool";

const client = new Spoosh("/api").use([
  devtool(),
  // other plugins...
]);
```

Open Chrome DevTools and navigate to the "Spoosh" panel to see your requests.

## Features

| Feature               | Description                                                |
| --------------------- | ---------------------------------------------------------- |
| **Request Timeline**  | See every request with timing, status, and duration        |
| **Plugin Steps**      | Watch middleware execution order with before/after diffs   |
| **State Inspector**   | Browse cache entries, subscriber counts, refetch or delete |
| **Event Log**         | View invalidations, refetch triggers, custom plugin events |
| **Status Badges**     | Pending, success, error, stale, fresh indicators           |
| **Filter & Search**   | Filter by operation type, search by path or query key      |
| **Theme Switching**   | Follows Chrome DevTools theme                              |
| **Sensitive Headers** | Toggle to reveal/hide auth headers with eye icon           |
| **Export**            | Save traces as JSON for analysis                           |
| **Settings**          | Max history size, auto-follow, show/hide passed plugins    |
| **Request Delay**     | Add a delay to every network request to test loading UI    |

## Request Delay

Use this to slow down network requests during development, so you can check loading states (spinners, skeletons, disabled buttons, optimistic updates).

You can set the delay in two places:

- The **Delay** button in the bottom bar of the Spoosh DevTools panel
- The extension popup (click the Spoosh icon in the browser toolbar)

Pick a preset (`500ms`, `1s`, `2s`, `3s`, `5s`) or type a custom value in milliseconds (max `60000`). When a delay is on, the toolbar icon shows a badge such as `1s`.

How it works:

- The delay runs right before the real network call, after all plugin middleware. Cache hits and deduplicated requests are not delayed, and optimistic updates still show at once.
- Each retry gets its own delay, the same as real latency.
- The value is stored in `sessionStorage`, so it stays after a page reload in the same tab and is cleared when the tab is closed.
- The request timeline shows a `Request delayed by Nms` step from `spoosh:devtool`.

## Options

```typescript
devtool({
  enabled: true,
  sensitiveHeaders: ["authorization", "cookie", "x-api-key"],
  maxHistory: 50,
  maxMessages: 100,
});
```

| Option             | Type       | Default                                         | Description                                |
| ------------------ | ---------- | ----------------------------------------------- | ------------------------------------------ |
| `enabled`          | `boolean`  | `true`                                          | Enable or disable the devtool              |
| `sensitiveHeaders` | `string[]` | `["authorization", "cookie", "x-api-key", ...]` | Headers to redact in UI and exports        |
| `maxHistory`       | `number`   | `50`                                            | Maximum number of traces to keep in memory |
| `maxMessages`      | `number`   | `100`                                           | Maximum messages per SSE subscription      |

## Production

The plugin does nothing when:

- `enabled: false`
- Running on server (SSR)

```typescript
devtool({ enabled: process.env.NODE_ENV === "development" });
```

## Documentation

See [full documentation](https://spoosh.dev/docs/react/devtool) for detailed usage.
