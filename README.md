# Bookmark Saver
All your browser bookmarks in one place on your own PC, kept up to date. For Windows 10 and 11, in English (US), Japanese, Korean, German and French.

- Finds the browsers on your PC and copies the bookmarks of the ones you choose, in real time, on a schedule or when you ask.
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
- Finds duplicates, dead links and forgotten bookmarks, and makes a daily backup.

**Status:** in development. There is no public version yet.

## Privacy
Your bookmarks stay on your PC. There is no account, tracking or advertising. The app contacts websites only for the things you switch on. The library is not encrypted, except for the private collection. The files in a sync folder are not encrypted either.

## Limits
- It never writes to your browsers.
- When Chrome, Edge or a similar browser encrypts its bookmark file, you need to add our small connector extension, which is in the app's folder.
- Chrome, Edge and similar browsers do not record when a bookmark was changed, so the app shows the changes it noticed itself.
- Pages behind a login, or built only by scripts, cannot be watched reliably.
- A forgotten password for the private collection cannot be recovered. Older backups and your browser can still contain a bookmark that you made private.
- Reminders appear while the app is running.
- Price alerts work only on pages that publish their price in the standard form for shops.

## For developers
Node 24 on Windows. `npm ci`, then `npm test`, `npm run e2e:flow` and `npm run e2e:look`. All tests use made-up browser profiles and never read yours. Installers are built only on GitHub.
