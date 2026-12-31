# Bookmark Saver
All your browser bookmarks in one place on your own PC, kept up to date. For Windows 10 and 11, in English (US), Japanese, Korean, German and French.

- Finds the browsers on your PC and copies the bookmarks of the ones you choose, in real time, on a schedule or when you ask.
- In real time, new, changed and deleted bookmarks arrive by themselves, and new browsers and profiles are added too.
- Keeps the name, link, description, date added and date modified, and searches all of it at once.
- Tells you when a website you watch has changed. A click opens it.
- Saves the text of a page, so you can search inside it and read it even when the website is gone (pictures and videos are not saved).
- Tells you when a price drops, reaches the amount you choose, or when a word appears or disappears.
- Keeps earlier versions of a saved page and shows what changed.
- Lets you highlight text in saved pages and add notes.
- Reminds you of a bookmark at the time you choose.
- Has a private collection, encrypted with your password.
- Keeps two or more PCs the same through a folder you choose, without an account.
- Suggests tags and related bookmarks. This is worked out on your PC, without any AI service.
- Combines duplicates by itself, only in the app and never in your browser. You can undo it for 30 days.
- Marks a bookmark with a red exclamation mark, and tells you, when its page is gone, moved, for sale or gives an error. Then it helps you repair the link: the new address, likely addresses on the same website, or the web archive.
- Brings back forgotten bookmarks and makes a daily backup.

**Status:** in development. There is no public version yet.

## Privacy
Your bookmarks stay on your PC. There is no account, tracking or advertising. The app contacts websites only for the things you switch on. The library is not encrypted, except for the private collection. The files in a sync folder are not encrypted either.

## Good to know before you install
- The app does not have a digital signature yet, so Windows may warn about an "unknown publisher". Get it only from FTFx Tech Solutions and compare its SHA-256 checksum with the one shown at the download.
- The app is provided as is, without any warranty. Keep your own copy of bookmarks that matter to you.
- Nobody can recover a forgotten password for the private collection, not even us.

The installer, the first start and Settings show the full list in all five languages.

## Limits
- It never writes to your browsers.
- When Chrome, Edge or a similar browser encrypts its bookmark file, you need to add our small connector extension, which is in the app's folder.
- Chrome, Edge and similar browsers do not record when a bookmark was changed, so the app shows the changes it noticed itself.
- Pages behind a login, or built only by scripts, cannot be watched reliably.
- Link checks are off until you allow them. Some websites turn away automatic checks, so the app can miss a problem or, rarely, report one that you do not see in your browser.
- A forgotten password for the private collection cannot be recovered. Older backups and your browser can still contain a bookmark that you made private.
- Automatic syncing and reminders work only while the app is running.
- Price alerts work only on pages that publish their price in the standard form for shops.

## For developers
Node 24 on Windows. `npm ci`, then `npm test`, `npm run e2e:flow` and `npm run e2e:look`. All tests use made-up browser profiles and never read yours. Installers are built only on GitHub.
