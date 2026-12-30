# Security
Please report a security problem privately: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not write it in a public issue. Only the newest version gets fixes.

- The window runs in a sandbox, loads nothing from the internet and can only ask for a fixed list of actions. Every request is checked.
- Websites are read in a separate process that never sees your library. Private network addresses are blocked unless you add them.
- Only web links can be opened. Text from websites is always shown as text.
- The private collection is encrypted with AES-256-GCM. The key comes from your password through scrypt, and it is kept in memory only while the collection is unlocked.
- Files from a sync folder are treated as untrusted: size limits, strict checks, and nothing in them can delete a bookmark for good.
- The connector accepts only our own extension and only reads bookmarks.

What it cannot do: the library (except the private collection) and the files in a sync folder are not encrypted, so any program running with your Windows account can read them. A program on your PC could also read private bookmarks while they are unlocked. Someone who already knows a link can check whether it is in the private collection.
