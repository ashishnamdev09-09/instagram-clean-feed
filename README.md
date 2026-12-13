# Instagram Clean Feed

Instagram Clean Feed is a Manifest V3 browser extension prototype for hiding
unwanted Instagram Web posts and Reels. It includes a popup for quick controls,
a dashboard for filtering preferences, and Chrome extension service/content
scripts for applying those preferences while browsing.

> [!NOTE]
> This repository is a local-development project. No extension package is
> published here yet, so install it by building the source and loading the
> generated folder as an unpacked extension.

## Features

- Strict and custom filtering modes
- Optional filtering for gender/appearance, nudity, suggestive content, Reels,
  Explore, and suggested posts
- Configurable confidence thresholds
- Account allowlists and blocklists
- Popup statistics and a settings dashboard
- Local browser storage through the Chrome Extensions API

## Requirements

- Node.js 18 or newer
- npm 9 or newer
- Google Chrome or another Chromium browser with support for Manifest V3
  unpacked extensions
- A local checkout of this repository

## Install and run locally

### 1. Clone the repository

```bash
git clone https://github.com/ashishnamdev09-09/instagram-clean-feed.git
cd instagram-clean-feed
```

If you already have the project files, open a terminal in the repository root
instead.

### 2. Install dependencies

```bash
npm ci
```

Use `npm install` only if you intend to update dependencies or the package lock
file.

### 3. Build the extension

```bash
npm run build
```

The build is written to `dist/`. Keep this folder because it is the folder you
will load into the browser.

If the build reports TypeScript or missing-manifest errors, see
[Troubleshooting](#troubleshooting) before loading the extension.

### 4. Load it in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** in the top-right corner.
3. Click **Load unpacked**.
4. Select the repository's `dist` directory.
5. Confirm that **Instagram Clean Feed** appears in the extensions list.

To open the popup, click the extensions puzzle-piece icon in Chrome's toolbar,
then pin or open **Instagram Clean Feed**.

### 5. Try it on Instagram

1. Open or refresh <https://www.instagram.com/>.
2. Open the extension popup.
3. Review the current mode and filtering settings.
4. Use the dashboard from the popup to adjust the preferences.
5. Reload Instagram after changing settings if a new filtering rule does not
   appear immediately.

Chrome may require you to grant or accept the extension for Instagram during
first use. Review the permission prompt before enabling the extension.

## Development

Start the Vite development server:

```bash
npm run dev
```

Vite is primarily used for compiling and previewing the popup/dashboard pages.
Use `npm run build` when creating the final extension folder.

Run the test suite:

```bash
npm test
```

Run type checking separately:

```bash
npm run typecheck
```

## Available npm scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and create the `dist/` extension build |
| `npm run preview` | Preview Vite output locally |
| `npm test` | Run Vitest once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run typecheck` | Run TypeScript checking without emitting files |

## Updating or rebuilding

Pull the latest source changes, reinstall dependencies if the lock file
changed, and rebuild:

```bash
git pull
npm ci
npm run build
```

Then open `chrome://extensions` and click the refresh/reload control for
**Instagram Clean Feed**.

## Troubleshooting

### The build fails

Review the first TypeScript error in the terminal. If dependencies are missing,
run `npm ci` again. Delete only generated build artifacts before retrying:

```bash
rm -rf dist
npm run build
```

Do not run the build command as `npm run dev` when you need an unpacked
extension; only `dist/` is intended for loading in Chrome.

### Chrome says the manifest or extension is invalid

The `dist/` directory must contain a valid `manifest.json`. Confirm it exists
and is not nested inside another folder before choosing **Load unpacked**.

### Changes do not appear on Instagram

- Reload the extension at `chrome://extensions`.
- Reload the Instagram tab.
- Check the extension service worker and page console for errors.
- Rebuild again after TypeScript or source changes.

## Project structure

```text
src/
  ai/                 Vision/model integration
  content/            Instagram page observation and filtering
  dashboard/          Dashboard UI logic
  popup/              Popup UI logic
  rules/              Strict filtering rules
  shared/             Shared types and constants
  storage/            Chrome storage helpers
  service-worker.ts   Manifest V3 background service worker
public/               Static extension assets
scripts/              Build helpers
tests/                End-to-end test files
```

## Privacy and data

Filtering preferences and statistics are intended to remain in Chrome's local
extension storage. Do not enter passwords or sensitive personal information
into this extension. Review source changes before sharing a local build.
