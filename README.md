<p align="left">
  <img src="icon.png" width="56" alt="Cadence icon" />
</p>

# Cadence

![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-555555?style=flat-square)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=141414)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Local--First-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Offline](https://img.shields.io/badge/Network-Offline%20%26%20Private-28C840?style=flat-square)

Cadence is a local year planner for the web, macOS, and Windows. January through December share one continuous, 31-column wall grid that fits the window without scrolling. The database starts empty. The desktop app uses the system WebView (WebKit on macOS, WebView2 on Windows), bundled Inter, and SQLite. The web version saves to the current browser profile and does not need a server or account.

## Screenshots

### Year Wall
![Cadence year wall view](docs/screenshots/home.jpg)

### Settings & Categories
![Cadence settings dialog](docs/screenshots/settings.jpg)

## Planning

- **Create & edit events**: Click any valid day, type a title, and press Enter. Drag across cells (including across month boundaries) to create a date range.
- **Move & resize**: Drag an event band from its middle to move it, or drag either end handle to resize it. Click a band to edit or delete it. Multi-year ranges are supported via the date fields.
- **Crowded days**: Click a **+count** badge on a day to view and edit all events on that date.
- **Categories**: Add, rename, recolor, or delete categories in **Settings** or directly inside the **New/Edit event** dialog. Deleting a category keeps its events and reassigns them to the first remaining category (at least one category is always kept). Individual event colors override category colors.
- **Appearance & window controls**: Toggle **System / Light / Dark** appearance from the top bar or **Settings**, click the clock button (or press `F`) for distraction-free **Focus mode**, and drag the top bar or use the integrated window controls to minimize, maximize/restore, or close.

| Key | Action |
| --- | --- |
| `N` / `T` | New event / jump to today |
| `←` / `→` | Previous / next year |
| `F` / `Escape` | Focus mode / exit or dismiss |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Delete` | Delete the selected event |
| `Tab`, then `Alt+←` / `Alt+→` | Focus calendar, move by one day |
| `↑` / `↓` on a day | Move to the preceding / following month |
| `Enter` on a day or band | Create or edit |

## Run from source

Install Node.js 22.18 or newer and npm. To try Cadence in a browser:

```sh
npm ci
npm run dev:web
```

Open `http://127.0.0.1:1420`. Calendar data is saved in that browser profile's local storage. It is separate from the desktop SQLite database and is not uploaded to the host. Use **Settings → Export JSON** and **Restore JSON** to move a calendar between browsers or devices.

For a production-like static build, run `npm run build:web`, then serve the generated `dist` directory with any static file server. To try it from GitHub, push the branch to a repository, enable **Settings → Pages → GitHub Actions**, and run the **Deploy web app** workflow (or merge it to `main`). The completed workflow shows the deployed URL in its deployment summary.

To run the Tauri desktop app, also install stable Rust. On Windows, install the Windows MSVC target, Visual Studio Build Tools with **Desktop development with C++** and the Windows SDK, and Microsoft Edge WebView2 Runtime. On macOS, install Xcode Command Line Tools (`xcode-select --install`). Then run:

```sh
npm run tauri dev
```

The desktop command starts Vite and the native application together, using SQLite for desktop storage.

## Host the web version on GitHub Pages

The repository includes a GitHub Actions workflow that builds the static web app and deploys `dist` to GitHub Pages whenever `main` changes. In the repository's **Settings → Pages**, select **GitHub Actions** as the build and deployment source. If your default branch is named something other than `main`, update the workflow's push trigger.

Vite sets the correct subpath automatically for project sites such as `https://OWNER.github.io/REPOSITORY/`. For a custom domain or a root site, set the workflow build step's `VITE_BASE_PATH` to `/`.

GitHub Pages can build from private repositories on eligible plans, but a private repository does not make its Pages site private. GitHub's access-controlled private Pages publishing is available for organization-owned sites on GitHub Enterprise Cloud. A Pages site from a personal account is public. The calendar itself stays in each visitor's browser profile either way; the site does not send event data to GitHub. See GitHub's docs for [private Pages access control](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites) and [repository plan availability](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#who-can-use-github-pages).

## macOS release

The **Desktop builds** GitHub Actions workflow builds the macOS `.app` and `.dmg` and the Windows NSIS `.exe` on their respective hosted runners. It runs for pull requests and pushes to `main`; download the matching artifact from the completed Actions run. The local commands below produce the platform bundles.

Build on a Mac with:

```sh
npm run tauri:mac
```

The app bundle and disk image are written under `src-tauri/target/release/bundle/macos/` and `src-tauri/target/release/bundle/dmg/`. Local builds are unsigned; macOS may require opening the app from Finder and approving it in **Privacy & Security**.

## Windows release and installation

```powershell
npm run tauri:windows
```

On Windows, run the resulting setup executable under `src-tauri/target/release/bundle/nsis/`. The standalone desktop executable is `src-tauri/target/release/cadence.exe`. Install WebView2 first on a machine that lacks it. Dependency and installer-tool downloads are needed for the first build, not for normal use. Local builds are unsigned.

## Storage and backups

All-day boundaries are inclusive ISO calendar dates, not timestamps. Desktop SQLite storage uses the operating system's app data directory (on Windows, `%LOCALAPPDATA%\studio.cadence.yearplanner\cadence.sqlite3`; on macOS, `~/Library/Application Support/studio.cadence.yearplanner/cadence.sqlite3`). Browser calendars use local storage for the current site and browser profile. **Settings → Export JSON** saves a versioned snapshot (`cadence-backup.json`). **Restore JSON** validates it and asks before replacing the calendar. Restoration is transactional and undoable. Undo/redo keeps the last 32 edits during the current application session.

## Structure and verification

- [Application shell & window controls](src/main.tsx)
- [Annual grid](src/YearWall.tsx) and [civil date arithmetic](src/calendar.ts)
- [Floating editor and settings](src/Dialogs.tsx)
- [Styling and light/dark themes](src/style.css)
- [SQLite persistence and history](src-tauri/src/db.rs), [schema migration](src-tauri/migrations/001_initial.sql), [native commands](src-tauri/src/main.rs)

```powershell
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```
