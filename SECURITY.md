# Security
Please report a security problem privately: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not write it in a public issue. Only the newest version gets fixes.

- The window runs in a sandbox, loads nothing from the internet and can only ask for a fixed list of actions. Every request is checked.
- Websites are read in a separate process that never sees your library. Private network addresses are blocked unless you add them.
- Only web links can be opened. Text from websites is always shown as text.
- The connector accepts only our own extension and only reads bookmarks.

What it cannot do: the library is not encrypted, so any program running with your Windows account can read it.
