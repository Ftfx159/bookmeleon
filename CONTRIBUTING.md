# Helping with BookMeleon
- **Found a problem?** Open an issue and say which Windows, which browser and which version of the app you use. Please leave out private links.
- **Speak Japanese, Korean, German or French?** Native speakers have not checked the translations yet. The texts are in `src/ui/lang`.
- **Want to change the code?** Open an issue first for anything bigger than a small fix. Run `npm test` and `npm run e2e:flow` before you send a pull request.

Rules every change follows:
1. The app only reads bookmarks in a browser. It never changes them there.
2. Nothing leaves the PC unless the person switched it on.
3. What the app does by itself can be undone.
4. Tests use made-up profiles only, never a real browser folder.
5. Tests that install something or change a PC run only on GitHub.
