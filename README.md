# Zoh Vector

A private, local-first app for training, work, money and reflection. Open **Guide.html** for the product review, first-run instructions, interpretation of metrics and test results. The clean source release has no saved records, external runtime libraries, telemetry, build step or server-side services.

## Run locally

In the extracted `zoh-vector` folder, run the following and open [the local app](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Use a consistent browser, profile and address. The port is part of the storage origin. A localhost installation works offline after the service worker has cached the shell. A phone needs a separate trusted HTTPS origin for installation. The portable edition embeds the assets and scripts in one HTML file and omits the service worker. Browser storage rules for local files vary.

## Restore and recovery

- Download a JSON backup from the current installation and store it **outside** all shared or served folders. Keep the old copy until you have verified the new one.
- Open **Backups → Restore backup** and check the totals. Restore replaces this browser's workspace. Use **Recover previous data** to inspect and restore an available safety copy. Export before switching browsers or installations.
- Vector keeps the `zoh-os-v3` key. When upgrading an older schema on the same origin it validates the old data and saves the original string at `zoh-os-v3_pre_v5` before upgrading. Replacements keep a rolling copy at `zoh-os-v3_before_restore`. The internal schema stays compatible with the previous release. Vector adds optional measures to goals and supports experiments and preferences. Saved tasks remain in the export for recovery. Leave old tabs closed during migration. Older clients can overwrite fields they do not understand.
- Storage and JSON exports are unencrypted. Anyone with access to the browser profile or scripts served at the same origin could read them. Use a dedicated trusted origin. Avoid private windows for ongoing use. Clearing site data removes local safety copies too.
- On a storage error, preserve an export first. Resolve permission or capacity issues, close other tabs and reload. A stale tab cannot automatically merge changes. To revert the application, serve a trusted copy of the original on a separate origin and restore a matching original backup there.

## Phone edition

Money uses the net amount logged for each calendar month. Quarter awards apply the level in the earning quarter and one of four rates (0%, 100%, 125%, 150%). Their estimated net amount affects the second payroll month after quarter end only. Existing receipt amounts always take precedence. Meeting dates before March 2026 are unavailable in the editor. Future bookings enter attainment at the start of their respective months.

The clean project is independent of the private transfer. A personal starter copy, if supplied separately, includes an encrypted snapshot and a browser-side unlock step. Never commit the private copy, access code, exported records or browser storage to source control. Keep a recent JSON export for updates after the initial transfer.

## Development

| Area | Responsibility |
| --- | --- |
| `index.html`, `css/` | Shell, typography, colour tokens, responsive layouts and component states |
| `js/store.js` | Record validation, date utilities, migration, writes, conflict detection and recovery |
| `js/model.js`, `js/belt.js` | Targets, score, comparisons, forecasts and Mat Log calculations |
| `js/pay.js`, `js/capital.js` | Take-home history, meeting controls, milestone pay, payroll estimates and sales comparisons |
| `js/calendar.js` | Shared training month, weekly totals, date selection and cross-links |
| `js/screens.js`, `js/sheets.js` | Training, finances, goals, reviews, settings and logging forms |
| `js/today.js`, `js/signals.js`, `js/insights.js` | Daily brief, check-ins, pace comparisons, trends and actions |
| `js/outcomes.js`, `js/reflection.js` | Measured goals, experiments and automatic recaps |
| `js/capital.js`, `js/training.js` | Earnings scenarios, training context and capture |
| `js/commands.js`, `js/ui.js`, `js/icons.js`, `js/main.js` | Search, navigation, reusable controls, keyboard handling and events |
| `sw.js`, `manifest.webmanifest` | Offline asset list, scoped cache lifecycle and installation |

Scripts are ordered in `index.html` and use the existing shared browser environment. Keep versioned CSS and script references in sync with `sw.js`. Increment the cache version after any change to a cached asset. Only the app shell and assets are needed for a static installation. Keep repository metadata, test files and backups outside the web root.

## Verification

Run `npm test` on a current Node.js release. No package installation is necessary. The optional end-to-end suite needs Python 3, Python Playwright and Chromium. Install the latter tools in a separate development environment if needed.

```sh
npm test
for file in js/*.js sw.js; do node --check "$file" || exit 1; done
python3 tests/browser.py
```

The browser suite starts a loopback server on an unused port and creates isolated test profiles. Set `CHROMIUM` to a local browser path if Chromium is outside the system path. No personal JSON is needed. There is no separate bundler or lint configuration.

## Credits

Inter, IBM Plex Mono and the Lucide icon subset are served locally. Their licence files are in `assets/`. The weekly waveform is drawn locally from recorded values.
