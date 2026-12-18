# Version history

[Back to SkillMallow](README.md)

## Unreleased

- Estimate tokens locally in the library and skill previews. Compare the full instructions with a selectable context size.

- Added local security checks for skill files and instruction warnings in install and update previews.

- Review and apply GitHub updates to skills installed by SkillMallow. Local changes block replacement and the previous folder is retained.

- Disable and re-enable personal or shared skill folders, with conflict checks before every move.

- Added a Windows x64 installer, native Windows file actions and Recycle Bin support for local skill folders.

## v0.14.0

- Install individual public GitHub skills from Marketplace after reviewing the instructions, files and destination.
- Uninstall a specific copy or link from the library with a recoverable move to macOS Trash. Both actions refresh the library automatically.

## v0.13.0

- Added an Apple silicon DMG with a Retina background and drag-to-Applications installation.
- Renamed the app to SkillMallow. The macOS bundle identifier and preference keys stay the same to preserve existing settings.
- Licensed the project’s original code under MIT and included the license in macOS builds.
- Added third-party notices and version-specific source links to packaged apps.
- Switched to a maintained YAML parser and bundled SQLite for OpenBot workspace scans.
- Remapped local build paths and added checks for private paths and the macOS app signature.

## Tagged versions

| Tag | Feature |
| --- | --- |
| `v0.1.0` | Original inventory |
| `v0.2.0` | Source tracking |
| `v0.3.0` | Duplicate, link and version checks |
| `v0.4.0` | Storage by skill and folder |
| `v0.5.0` | Open instructions and reveal their location in Finder |
| `v0.6.0` | Marketplace with trending skills and repository links |
| `v0.7.0` | Marketplace ranking by GitHub stars |
| `v0.8.0` | Expandable Marketplace groups by GitHub repository |
| `v0.9.0` | GitHub clone URLs and global, monthly and daily skill rankings |
| `v0.10.0` | Apps in Marketplace with three separate rankings |
| `v0.11.0` | Open skill and app repositories directly on GitHub |
| `v0.12.0` | Search public GitHub repositories by name or link in Skills and Apps |
