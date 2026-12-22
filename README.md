# Zoh Vector

A private, local-first app for training, work, money and goals. It has no accounts, no telemetry, no build step and no external runtime libraries. Records stay in the browser. **Guide.html** explains how to use it.

**Live app:** https://zohayrahmad.github.io/zoh-os-3.html/

## How it is organised

Every chart is one strip of folded satin, the same material as the logo, drawn from the records. It shows its lit face where the numbers rise and its shaded face where they fall. What has not happened yet turns to glass. Drag along it to move through time. The five areas keep one satin each: gym ember, jiu-jitsu violet, Gartner blue, money jade and goals rose.

- **Today** opens with the week score against the usual score by the same weekday, then one suggestion. **Within reach** lists records that are close enough to finish soon. The week board logs as well as shows. Four boxes hold gym, jiu-jitsu, meetings and take-home for the week, the month or the year. **Arrange Today** hides and reorders the parts.
- **Quick log** takes one-tap splits, plain sentences (“legs and core yesterday, 4 out of 5”) or a form. One-tap logs ask for a rating in the same toast.
- **Train** has the gym rotation and the blue belt estimate, with a slider that turns sessions per week into a date.
- **Money** shows pay ahead (including the Gartner award in its pay month), and a payout ribbon with one dot per meeting. Drag past your count to see what more meetings would pay. **Remote sales** can be switched off: closes stay saved, and nothing counts them until it is back on.
- **Goals** opens on **Horizon**, which dates the next milestones from the pace of recent weeks. Its sliders ask what a different pace would do and change nothing until you keep it. Goals can be connected to the logs in one go.
- **Review** covers the week, month, quarter and year. The week compares your best weeks with the rest and draws an image to share. The year maps every day, plays a recap, and holds yearly targets with pace.
- **Search** opens any day by date, such as “12 October”.

## Run locally

In the extracted `zoh-vector` folder, run the following and open [the local app](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Use a consistent browser, profile and address. The port is part of the storage origin. A localhost installation works offline after the service worker has cached the shell. A phone needs a separate trusted HTTPS origin for installation. The portable edition embeds the assets and scripts in one HTML file and omits the service worker. Browser storage rules for local files vary.

## Restore and recovery

- Download a JSON backup from the current installation and store it **outside** all shared or served folders. Keep the old copy until you have verified the new one.
- Open **Backups → Restore backup** and check the totals. Restore replaces this browser's workspace. Use **Recover previous data** to inspect and restore an available safety copy. Export before switching browsers or installations.
- Vector keeps the `zoh-os-v3` key. When upgrading an older schema on the same origin it validates the old data and saves the original string at `zoh-os-v3_pre_v5` before upgrading. Replacements keep a rolling copy at `zoh-os-v3_before_restore`. The internal schema stays compatible with the previous release. Vector adds optional measures to goals and supports experiments, preferences, yearly targets (`plans`), a monthly saving amount (`money.monthlySave`) and the order of Today (`settings.today`). Copies that predate a field ignore it. Saved tasks remain in the export for recovery. Leave old tabs closed during migration. Older clients can overwrite fields they do not understand.
- Storage and JSON exports are unencrypted. Anyone with access to the browser profile or scripts served at the same origin could read them. Use a dedicated trusted origin. Avoid private windows for ongoing use. Clearing site data removes local safety copies too.
- On a storage error, preserve an export first. Resolve permission or capacity issues, close other tabs and reload. A stale tab cannot automatically merge changes. To revert the application, serve a trusted copy of the original on a separate origin and restore a matching original backup there.

## Phone edition

Money uses the net amount logged for each calendar month. Quarter awards apply the level in the earning quarter and one of four rates (0%, 100%, 125%, 150%). Their estimated net amount affects the second payroll month after quarter end only. Existing receipt amounts always take precedence. Meeting dates before March 2026 are unavailable in the editor. Future bookings enter attainment at the start of their respective months.

The clean project is independent of the private transfer. A personal starter copy, if supplied separately, includes an encrypted snapshot and a browser-side unlock step. Never commit the private copy, access code, exported records or browser storage to source control. Keep a recent JSON export for updates after the initial transfer.

## Development

| Area | Responsibility |
| --- | --- |
| `index.html`, `css/app.css` | Shell, colour tokens, component states and both themes |
| `js/store.js` | Record validation, date utilities, migration, writes, conflict detection and recovery |
| `js/model.js`, `js/belt.js` | Targets, score, comparisons, forecasts and Mat Log calculations |
| `js/ribbon.js` | The satin ribbon: its geometry, shading and motion |
| `js/field.js` | Readings and the ribbon you drag along |
| `js/horizon.js` | Milestone dates, pace sliders and Within reach |
| `js/days.js` | One day in full, and the map of the year |
| `js/year.js` | Yearly totals, targets and pace, the recap and the images to share |
| `js/pay.js`, `js/capital.js` | Take-home history, the payout ribbon, milestone pay, payroll estimates and sales comparisons |
| `js/calendar.js` | Training month, weekly totals and date selection |
| `js/screens.js`, `js/sheets.js` | Train, Money and Review screens, settings and logging forms |
| `js/today.js`, `js/signals.js`, `js/insights.js` | Suggestions, the week board, check-ins, pace comparisons and patterns |
| `js/outcomes.js`, `js/reflection.js` | Goals, connecting goals, wins, experiments and daily recaps |
| `js/training.js` | Rotation, body map and training context |
| `js/commands.js`, `js/ui.js`, `js/icons.js`, `js/main.js` | Shell, search, sentence parsing, reusable controls, keyboard handling and events |
| `sw.js`, `manifest.webmanifest` | Offline asset list, scoped cache lifecycle and installation |

Scripts are ordered in `index.html` and use the existing shared browser environment. Keep versioned CSS and script references in sync with `sw.js`, and keep `vector.html` identical to `index.html` (installed copies start from it). Increment the cache version after any change to a cached asset. Only the app shell and assets are needed for a static installation. Keep repository metadata, test files and backups outside the web root.

## Verification

Run `npm test` on a current Node.js release. No package installation is necessary. The optional end-to-end suite needs Python 3, Python Playwright and Chromium. Install the latter tools in a separate development environment if needed.

```sh
npm test
for file in js/*.js sw.js; do node --check "$file" || exit 1; done
python3 tests/browser.py
```

The browser suite starts a loopback server on an unused port and creates isolated test profiles. Set `CHROMIUM` to a local browser path if Chromium is outside the system path. No personal JSON is needed. There is no separate bundler or lint configuration.

## Credits

Mona Sans and the Lucide icon subset are served locally. Their licence files are in `assets/`. The body map, belt and ribbons are drawn from recorded values.
