# Security and privacy

[Back to SkillMallow](README.md)

## Reporting a security concern

Use **Security → Report a vulnerability** on GitHub if private reporting is available. Otherwise, ask the maintainer for a private contact channel without sharing details of the issue.

Use a minimal example with fictional skills. Remove usernames, home directories, private repository names, workspace names, credentials and skill text from any logs or images. Never attach a real agent database, lockfile, raw inventory dump or signing key.

## Data handling

| Action | Data and destination |
| --- | --- |
| Open the library or rescan | Rust reads [local files and workspace records](docs/guide.md#what-the-count-means). Scanning makes no network requests. |
| Save preferences or a source | The app stores stars, layout, sort order, built-in visibility and custom URLs locally. Avoid putting secrets in saved links. |
| Browse Marketplace | The selected ranking can contact The Skill Leaderboard, skills.sh, OSS Today and GitHub for public data. The app caches rankings locally. |
| Search GitHub | GitHub receives the submitted text or the owner and repository. Switching categories during an active search can repeat it. Expanding a result can request the repository’s public file list. |
| Review and install a skill | SkillMallow requests a public repository revision, file tree and SKILL.md from GitHub. Confirmation downloads the remaining public files from raw.githubusercontent.com at the same revision. It stages the files locally and refuses to replace an existing destination. |
| Check or apply a skill update | On request the app sends the recorded public repository and revision to GitHub, compares file identities locally and backs up the previous copy before replacing it. Local file contents stay on the device. |
| Uninstall a skill | After confirmation, Rust rechecks the selected scan ID, folder or link identity and SKILL.md contents. It asks macOS to move that entry to Trash. This makes no network requests and has no permanent deletion fallback. |
| Scan skills for security patterns | Local, read-only checks of instructions and supported text files. Results include relative paths and line numbers. The app does not send matches to a server or run the files. |
| Check URL | The selected host receives an anonymous HTTPS request for the displayed URL. Access restrictions can make a working link look unavailable. |
| Open or copy | The selected page opens in your default browser. Copied URLs and paths go to the system clipboard. Your browser, clipboard manager or sync settings may retain them. |

Keep credentials and private queries out of online searches. Remote services receive ordinary request metadata such as the requester’s IP address. The app does not upload your local inventory to rank repositories.

## Third-party skills

Review the source and file list before installing. A listed repository or local source receipt is not an endorsement. SkillMallow does not execute downloaded files, but an agent may use them. Do not grant a skill access to sensitive information or commands you do not trust.

## Opening SkillMallow on macOS

SkillMallow 0.15.0 for Mac uses an ad hoc signature. It has no Apple Developer ID signature or notarization, so macOS may block the first launch. See [Apple’s guidance](https://support.apple.com/en-us/102445). If macOS reports malware or damage, do not open the app.

The optional checksum on the release page lets you check file integrity. It does not verify the publisher’s identity.

## Windows installation

The Windows x64 installer is unsigned. Windows may show a SmartScreen warning. Download the installer from the project's GitHub Releases page. The installer runs for the current user. Windows file actions use Notepad, File Explorer and the Recycle Bin. Only local folders with no directory links are eligible for changes.

## Before distributing a build

Use `npm run app` on macOS. It remaps Rust build paths, rejects local home, workspace and temporary path strings in the app bundle and verifies the local signature. For distribution, [build the DMG](docs/guide.md#package-a-disk-image) and publish the verified image with its matching checksum. These checks cover specific patterns. Review the files and test a clean build before sharing.

The local build is ad hoc signed. Developer ID distribution and notarization are separate release steps. Never ship an old development build, the entire working directory or a copy of the app’s local data.
