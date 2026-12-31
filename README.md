<p align="center"><img src="build/logo.svg" width="104" alt="BookMeleon logo: a chameleon whose neck is a bookmark"></p>
<h1 align="center">BookMeleon: bookmark manager for Windows</h1>
<p align="center">All your bookmarks from Chrome, Edge, Firefox and more in one private, searchable place.<br>Free and open source, for Windows 10 and Windows 11. No account, no server, no tracking.</p>
<p align="center">
  <a href="https://github.com/Ftfx159/bookmeleon/releases/latest"><img alt="Latest version" src="https://img.shields.io/github/v/release/Ftfx159/bookmeleon?label=version"></a>
  <a href="https://github.com/Ftfx159/bookmeleon/actions/workflows/build.yml"><img alt="Tests" src="https://github.com/Ftfx159/bookmeleon/actions/workflows/build.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="For Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-1f4fe0">
</p>
<p align="center"><b><a href="https://github.com/Ftfx159/bookmeleon/releases/latest">Download for Windows</a></b> · <a href="#what-it-does">Features</a> · <a href="#install">Install</a> · <a href="#questions">Questions</a> · <a href="https://github.com/Ftfx159/bookmeleon/issues/new/choose">Report a problem</a></p>

![BookMeleon, a free bookmark manager for Windows: the overview with synced browsers, link problems and new bookmarks](docs/overview.png)

## Why BookMeleon
- **Nothing to set up.** Most open-source bookmark managers need your own server. This one is a normal Windows app.
- **It keeps itself up to date.** Add, rename or delete a bookmark in your browser, and the app notices by itself.
- **It never changes your browsers.** It only reads your bookmarks.
- **Your bookmarks stay on your PC.**

## What it does
| | |
|---|---|
| **Sync all browsers** | Finds the browsers and profiles on your PC and copies the bookmarks of the ones you choose: in real time, on a schedule, or when you ask. New browsers can join by themselves. |
| **Search everything** | Searches names, links, descriptions, notes, tags, folders and the text of saved pages. Quick search (Alt+Shift+B) opens over any program. |
| **Find broken links** | Marks a bookmark in red when its page is gone, moved, for sale or gives an error. Then it helps you repair it: the new address, likely addresses on the same website, or the web archive. |
| **Remove duplicates** | Combines copies of the same link by itself, only in the app. You can undo it for 30 days. |
| **Watch websites** | Tells you when a page you watch has changed, and shows what was added and removed. |
| **Price alerts** | Tells you when a price drops or reaches the amount you choose, and keeps the price history. |
| **Read offline** | Saves the text of a page, so you can read and search it even when the website is gone. Keeps earlier versions. |
| **Highlights and notes** | Mark text in a saved page and write your own notes. |
| **Reminders** | Brings a bookmark back at the time you choose. |
| **Collections and tags** | Sort by hand, or with a saved search that fills itself. Suggests tags, worked out on your PC without any AI service. |
| **Private collection** | Encrypted with your own password (AES-256-GCM). |
| **More than one PC** | Keeps PCs the same through a folder you choose, such as a cloud drive or a USB stick. No account. |
| **Import and export** | HTML, CSV and JSON, so you can always leave. |
| **Backups** | Made every day by itself. |
| **Updates from the app** | Tells you about a new version, checks that the file is the official one, and installs it when you say so. |
| **Five languages** | English (US), Japanese, Korean, German and French. |

## Screenshots
**Search all bookmarks at once**

![Searching the bookmarks of Chrome, Edge and Firefox together](docs/search.png)

**Find and repair broken bookmarks**

![A list of broken and moved bookmarks, with buttons to fix them](docs/repair.png)

**Read saved pages offline, with highlights**

![A saved web page with highlighted text](docs/reader.png)

<details>
<summary><b>More pictures</b>: website changes, price alerts, browsers</summary>

**See what changed on a website**

![Websites that changed, with the new text](docs/updates.png)

**Follow a price**

![The price history of a product and an alert at a chosen price](docs/price.png)

**Choose which browsers to sync**

![Google Chrome, Microsoft Edge and Mozilla Firefox profiles, synced in real time](docs/browsers.png)

</details>

The bookmarks in these pictures are made up.

## Supported browsers
Google Chrome, Microsoft Edge, Mozilla Firefox, Brave, Vivaldi, Opera, Opera GX, Chromium, LibreWolf, Waterfox, Zen and Floorp. You can add the folder of another Chromium or Firefox browser yourself. Chrome, Edge and Firefox are tested with the real browser for every installer we build; the others are not yet.

## Install
1. Download `BookMeleon-Setup-<version>.exe` from the [latest release](https://github.com/Ftfx159/bookmeleon/releases/latest).
2. Open it and follow the steps. It installs only for you and needs no administrator password.
3. Choose your browsers. That is all.

The installer is **not signed yet**, so Windows may warn about an "unknown publisher". Before you continue, check that the file is the real one:

```powershell
Get-FileHash .\BookMeleon-Setup-*.exe
```

The result must be the same as the SHA-256 on the release page. The installer is built and tested by GitHub from the code you see here.

**Which Windows?** Windows 10 and Windows 11, 64-bit, also Windows 11 on ARM. Windows 7 and 8 are not supported. It is not tested yet on a real Windows 10 PC, so please tell us if something is wrong there.

## Privacy
- No account, no tracking and no advertising. Your bookmarks are not sent to us or anyone else.
- The app contacts the websites you saved only for the things you switch on, such as link checks and watching. Those websites then see your internet address, like on any visit.
- After the first setup, the app asks ftfxtechsolutions.com once a day for the newest version. Nothing about your bookmarks or your PC is sent, and you can switch it off in Settings.
- The library is not encrypted, except for the private collection. The files in a sync folder are not encrypted either.
- [SECURITY.md](SECURITY.md) explains how the app is protected and what it cannot protect.

## Good to know
- **Connector:** when Chrome, Edge or a similar browser encrypts its bookmark file, you need to add our small connector extension. It comes with the app and only reads bookmarks.
- Syncing and reminders work while the app is running. It can start with Windows and stay in the tray.
- Pages behind a login, or built only by scripts, cannot be watched reliably. Some websites turn away automatic checks, so a link check can sometimes be wrong.
- Price alerts work only on pages that publish their price in the standard form for shops.
- Saved pages contain text only, no pictures or videos.
- **Nobody can recover a forgotten password** for the private collection, not even us.
- The app is provided as is, without any warranty. Keep your own copy of bookmarks that matter to you.

## Questions
**How do I see Chrome, Edge and Firefox bookmarks in one place?** Install BookMeleon and tick the browsers. Their bookmarks appear in one list, and stay up to date.

**Does it delete or change bookmarks in my browser?** No. It only reads them. What you change in the app stays in the app.

**What happens when I delete a bookmark in the browser?** The app keeps it and marks it "Removed in browser". You can change that for each browser.

**Can it find dead links and duplicate bookmarks?** Yes. Duplicates are combined by themselves. Link checks are off until you switch them on.

**Is it really free?** Yes, and the code is open under the MIT license.

**How do I get a newer version?** The app tells you about it. Select **Update now**: it downloads the file, compares its SHA-256, installs it and opens again. Version 0.7.1 cannot do this yet, so it needs one manual download.

**How do I remove the app?** In Windows Settings > Apps. It asks whether to keep your library.

## For developers
Node 24 on Windows:

```powershell
npm ci
npm test
npm run e2e:flow
npm run e2e:look
```

All tests use made-up browser profiles and never read yours. Installers are built only on GitHub: see [the workflow](.github/workflows/build.yml) and [CONTRIBUTING](CONTRIBUTING.md).

If BookMeleon helps you, a star on GitHub helps other people find it.

---
Made by [FTFx Tech Solutions (OPC) Private Limited](https://ftfxtechsolutions.com). Also by us: [Resource OS](https://github.com/Ftfx159/resource-os), a free PC cleaner and health check for Windows. Chrome, Edge, Firefox and Windows are trademarks of their owners, who did not make or endorse this app.
