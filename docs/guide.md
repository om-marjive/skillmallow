# SkillMallow guide

[Overview](../README.md) · [Library](#library) · [Marketplace](#marketplace) · [Checks](#library-checks) · [Sources](#track-a-skills-source) · [Scan locations](#what-the-count-means) · [Development](#development)

## Library

- Pick a character or an agent name to filter the shelf.
- Choose **Marketplace** to browse skills and apps and copy GitHub clone links.
- Use **⌘ K** on Mac or **Ctrl K** on Windows to search skill names, descriptions, agents, OpenBot workspaces, source links and authors.
- Star a skill for quick access. Use **Filters** to find shared skills and disabled copies, or include built-ins.
- Open a skill to inspect its paths, source, assignment status and instruction excerpt. Press **Esc** to return.
- Under **Locations**, choose **Open SKILL.md** to read the full instructions in a text editor. Use **Show in Finder** or **Show in File Explorer** to reveal the file.
- Select **Largest first** to sort by space on disk. Select it again for alphabetical order.
- Select **Rescan** after making changes in an agent.

## Marketplace

Choose **Skills** or **Apps**. Typing filters the current ranking locally and keeps each repository’s rank.

### Search GitHub

Press **⌘ K** on Mac or **Ctrl K** on Windows, type a project name such as `ecc`, then press **Enter** or choose **Search GitHub**. Both views can find public repositories outside the rankings. For a specific project, paste `affaan-m/ecc`, `https://github.com/affaan-m/ecc` or its `.git` clone link. Direct lookups work in either view. **Esc** or **Back to rankings** clears the search and restores the previous ranking.

Name searches use up to 50 GitHub matches by name and description. If no likely skill appears, Skills also checks up to 50 matches that mention `SKILL.md` in GitHub’s index. SkillMallow uses names, descriptions and topics to suggest results for each view, prioritizing exact names and then stars. Classification is approximate. **Show other GitHub matches** reveals the remaining repositories.

Expand a Skills result to see up to 1,000 distinct folder names containing `SKILL.md` on the default branch. A root skill uses the repo name. SkillMallow reads the Git tree without downloading skill contents. Folder names can differ from declared skill names, and large trees may be incomplete or exceed the response size limit.

### Skills

- **Global Top 30** shows the 30 most-starred repositories in [The Skill Leaderboard catalog](https://www.skillleaderboard.com/developers).
- **Trending · 30d** ranks the same catalog by stars gained over 30 days. Only positive gains appear. **Est.** marks estimates from the source. The smaller star count is the lifetime total.
- **Trending · 24h** uses the [skills.sh daily leaderboard](https://www.skills.sh/trending). The top skill’s daily installs determine repository order. Choose **GitHub stars** to reorder this set by lifetime stars. Missing star counts appear as a dash after zero.

Expand a ranked repo to see its listed skills. Install counts cover the first batch of the [skills.sh ranking](https://www.skills.sh/). When no installs are listed for a repo, expanding it requests up to 100 skill names from The Skill Leaderboard. **In library** means a visible local skill matches both the name and repository.

### Apps

**Global Top 30** ranks active, non-fork projects from three [GitHub repository searches](https://github.com/search?type=repositories) by total stars. SkillMallow considers up to 100 results per search across desktop, web, mobile, command-line and self-hosted software. It uses repository names and descriptions to identify apps and filter out libraries, frameworks and lists. This can miss apps or include other projects.

**Trending · 30d** and **Trending · 24h** rank apps by stars gained in the selected window. SkillMallow combines [OSS Today](https://osstoday.dev/) with its Swift and Kotlin rankings for broader mobile coverage. Only projects tracked by these feeds can appear. Gains use the history available to the source, which can be shorter than the selected period. **≈** marks rounded gains. Expand an app to read its description and see its clone URL.

### Opening, copying and refreshing

Select **GitHub ↗** beside **Copy repo** on any skill or app to open the repository in your default browser. On narrow windows, use the **↗** button. Your search and ranking stay in place. For example, Hallmark opens at `https://github.com/Nutlope/hallmark`.

**Copy repo** copies only the GitHub HTTPS clone URL, for example `https://github.com/Nutlope/hallmark.git`. You can paste the same link into Marketplace search. Copying a link leaves your agents unchanged.

Marketplace caches public rankings for 15 minutes. **Refresh** requests fresh data. Global and monthly skills share one dated snapshot. Daily skills use public GitHub repository lookups. App rankings are cached separately for each period. If a feed fails, the last saved ranking appears with its timestamp when available. The browser preview uses sample data.

GitHub receives the submitted name or owner and repository. Switching between Skills and Apps during a GitHub search repeats the lookup for the selected view. SkillMallow keeps search results in memory and never sends your local inventory or account token. Anonymous GitHub requests are subject to rate limits.

## Install a skill

In **Marketplace → Skills**, expand a listed repository or search by GitHub URL. Choose **Install** on one skill. If more than one folder matches, select the exact folder. Check the repository, commit, SKILL.md and files before you select a destination and confirm. Skills can influence agent behavior and may include executable scripts.

- **Shared** writes to `~/.agents/skills` for Codex and OpenBot. Antigravity and other compatible tools can also see this folder.
- **Codex** uses the personal skills folder under `CODEX_HOME` (default `~/.codex/skills`). Use Shared for agents that only discover the common location.
- **Claude Code** uses the personal skills folder under `CLAUDE_CONFIG_DIR` (default `~/.claude/skills`).
- **Antigravity** uses `~/.gemini/config/skills`.

SkillMallow downloads regular, non-hidden files from the selected folder at the reviewed commit, adds a local source receipt and rescans. **Install elsewhere** offers other destinations. Existing folders and links are never overwritten. Restart your agent if it does not detect the new skill automatically.

Limits include 96 files, 4 MiB per file, 1 MiB for SKILL.md and 16 MiB total. Truncated trees, missing or invalid manifests, unsafe paths, links, submodules and nested skills can prevent installation. The Apps view only offers repository links.

## Update a skill

For a copy installed through SkillMallow, open the skill and choose **Check for updates** at the active location. SkillMallow compares the recorded Git revision with the current default branch, within that skill folder. Review the file changes and new instructions. Choose **Update skill** to apply the reviewed revision. Changed or extra files block replacement. A shared update affects all readers.

The old folder stays under .skillmallow-backups next to the agent’s skills directory. To restore it, move the current copy aside, return the previous folder to its original location and rescan. The backup uses disk space until you remove it. A custom source URL alone cannot establish a trusted installed revision.

## Disable or enable a copy

Open a skill and select **Disable** beside an eligible folder. SkillMallow moves it from the agent’s skills directory to a sibling folder named .skillmallow-disabled. **Filters → Disabled** finds these copies. **Enable** moves the folder back. Either action stops if a copy already exists at the destination. Shared locations affect all readers. Restart the agent to reload its available skills. Built-ins, links and managed workspace assignments stay under their agent’s control.

## Uninstall a skill

Open a skill in the library, find the exact location and choose **Uninstall**. Check the path and agent before confirming the move to Trash or the Recycle Bin. The library refreshes automatically.

- **Folder** moves the whole folder, including local changes and supporting files. Other independent copies stay in place.
- **Link** moves only the folder link. The original folder stays in place. If another installation links to a folder you want to remove, uninstall the link first.
- **Shared folder** affects every agent using that location. Codex and OpenBot both read `~/.agents/skills`.

To undo, restore the item from Trash or the Recycle Bin to its original location and choose **Rescan**. You can recover it until the bin is emptied.

Built-ins and OpenBot workspace assignments stay under the agent’s control. SkillMallow offers removal only for eligible personal and shared locations. It leaves other installers’ lockfiles alone. If a path or its instructions change, rescan and review the location again.

## Opening a specific installation

Each installation has its own file actions and **Copy path** button. A selected agent’s copies appear first. If you choose **Inspect** from a duplicate or conflict, that exact location comes first. Expand **OpenBot mirror** to access a second workspace copy when present.

File actions are available in the desktop app. They use IDs from the current scan. SkillMallow rechecks the location and file identity before asking the operating system to open it. For a linked SKILL.md, the editor opens the Markdown target and the file manager selects the installed link. If a skill moved, was replaced or became unavailable, choose **Rescan**. Changes you save in the editor affect the actual installation, including agents sharing that file.

## Storage

Cards and list rows show the space occupied by each skill’s files. The total above the cards covers all matching skills, including results below **Show more**. An agent filter limits the size to that agent’s installations. Disabled and missing-source filters also narrow the locations counted. Open a skill and expand its storage summary to compare all its visible installations by folder, including OpenBot mirrors.

On macOS, **on disk** counts the blocks allocated to regular files in decimal KB, MB or GB. **File content** uses the length of those files. The scanner includes scripts, assets, nested directories and hidden files. It reads file metadata for this measurement without opening the supporting files. It resolves a linked skill folder and a validated SKILL.md link, and skips other internal symlinks. Directory overhead, caches outside skill folders and agent databases are excluded.

The total counts a shared file once by device and inode, even when several paths or agents reference it. Independent copies use space even when their instructions match. Folder amounts can overlap. Filesystem compression, snapshots and cloned blocks affect how much space deletion would free. Incomplete scans show a warning and a lower bound or an unavailable size. A scan checks up to 100,000 entries per skill folder and 500,000 across the library.

## Token estimates

SkillMallow estimates the context needed to load the entire SKILL.md, including front matter, with the offline o200k_base tokenizer. Expand the token row on a skill to compare different context sizes. The library total counts identical instructions once in the visible results, including matches below **Show more**. Installed, disabled or listed skills do not necessarily consume any context. Actual usage depends on the agent, model and files loaded.

## Review security

Choose **Checks → Security → Scan skills** to review locations for the selected agent. Expand a finding for its relative file path and line number. The scan flags patterns such as direct download and execution, sensitive configuration access, recursive deletion, uploads and attempts to override instructions. Examples in documentation can trigger warnings. A clean scan cannot establish safety.

Checks read up to 512 entries, 8 MiB of text and 50 findings per location, with a 1 MiB file limit. Binary files, nested links and Git history are skipped. Marketplace previews check the instructions alone. Review supporting files before letting an agent use the skill.

## Library checks

Choose **Checks** beside the agent tabs. Choose an agent to see groups involving it, including the other agents in each comparison. Library search and starred filters do not hide findings. The built-in setting applies to both views.

**Duplicates** groups separate installations with byte-identical SKILL.md files by SHA-256. Links to one file count once. OpenBot workspaces using the same assigned skill ID also count once. Expand a finding to inspect its agents and paths. Scripts and other supporting files may differ. Nothing is deleted.

**Broken links** shows broken folder and manifest symlinks, missing SKILL.md files, missing OpenBot assignments or mirrors, and missing relative Markdown link and image targets inside each scanned skill. The scanner checks up to 512 distinct local targets per file. It skips external URLs, absolute paths, templates and paths above the skill directory. Unreadable files produce scan warnings.

To check an individual online source, open its skill and select **Check URL**. This sends an anonymous HTTPS HEAD request to the displayed URL on GitHub, raw.githubusercontent.com, GitLab, Bitbucket or skills.sh. It does not follow redirects. The findings include 410 responses and possible missing or private sources (404). Access restrictions, redirects and network failures remain unverified. Online results clear on rescan or restart.

**Conflicts** compares skills by name across agents and workspaces, ignoring capitalization and extra spaces. It reads `version` or `metadata.version` from SKILL.md. Labels like `v1`, `1.0` and `1.0.0` match. Prerelease and build labels stay distinct. OpenBot assignment versions are compared only for the same OpenBot skill ID, including disabled assignments.

Expand a finding to compare versions, source links, paths and the first ten characters of each SKILL.md hash. If instructions differ without a clear version difference, the app flags the contents for review. Different upstream links can indicate unrelated projects sharing a name. SkillMallow never picks a winner or edits installed skills.

## Track a skill’s source

Open a skill and look under **Source**. A link can come from a local SkillMallow receipt, an OpenBot assignment, a matching installer record in `~/.agents/.skill-lock.json`, the skill folder’s own Git origin, or the skill’s front matter. The label identifies the evidence. A declared homepage can point to the upstream project without identifying the exact download. SkillMallow never infers an origin from an unrelated URL in the instruction text.

If there is no recorded link, choose **Filters → Missing source link** and open a skill. **Add source link** saves an HTTPS repository or website on this device. Use a canonical address without credentials, a query or a fragment. A custom link is marked **Saved by you**. Removing it restores the detected source. The app never contacts these URLs during a scan.

A saved link follows a physical skill folder through edits and is shared by symlink aliases. OpenBot assignments use the skill ID so the same library skill can be tracked across multiple workspaces. Separate folders with matching instructions retain their own links. Reusing a folder for a different skill can retain the prior saved link. Installing on another computer will not transfer your saved links.

## What the count means

The agent tabs reflect known skill folders. Codex and OpenBot share the `~/.agents/skills` location, so a shared entry can appear under both even if only one app is installed. The mascots represent the four supported agents.

Cards group SKILL.md files by the SHA-256 hash of their contents. Two separate OpenBot assignment IDs remain separate even with identical content. A shared skill can appear in several agent totals. Built-ins are hidden initially. Availability is inferred from storage and does not prove that a runtime has loaded a skill. SkillMallow does not track usage.

| Agent | Scanned sources |
| --- | --- |
| Codex | `$CODEX_HOME/skills` (defaults to `~/.codex/skills`), the optional `.system` folder and `~/.agents/skills` |
| Claude Code | `$CLAUDE_CONFIG_DIR/skills` (defaults to `~/.claude/skills`), including linked skill directories |
| Antigravity | `~/.gemini/antigravity/skills`, `~/.gemini/config/skills`, the shared Gemini location `~/.gemini/skills`, and optional `~/.gemini/antigravity/builtin/skills` |
| OpenBot | `~/.agents/skills` and workspaces listed in the read-only `projection_agents` table. Each assignment is counted once using its lockfile, including disabled skills. Unlocked folders and optional managed skills are also scanned. |

The OpenBot adapter targets the 0.91.1 database format. When the database has no journal files, the scanner checks its size and modification time before and after a read-only query. Active databases use normal read-only SQLite access so the WAL remains visible.

The scanner discovers direct child skill directories and reads regular SKILL.md files up to 1 MiB. It skips arbitrary project folders, plugin caches, cloud accounts and archived bundles. Packed skills with additional folders may appear separately. Stars are associated with file content and may need to be reapplied after an update. The app stores stars, layout, sort order, source links and the built-in preference locally, outside the repository. Scanning never executes skill text or edits agents.

## Development

Use a current stable Rust toolchain and Node.js 22.12 or later. On macOS install the Xcode Command Line Tools. For Windows see the [Windows build](#windows-build) section.

```sh
npm ci
npm run desktop
```

On macOS, `npm run app` builds a fresh application in `src-tauri/target/release/bundle/macos/`. The local build remaps Rust paths, checks the bundle for local home, project and temporary paths, and verifies the ad hoc signature. It skips notarization. The browser-only `npm run dev` uses illustrative skills. The native app gets its data from the Rust command.

The app bundle includes the project license and the notices for React Bits and the fonts under `Contents/Resources/_up_/`. The packaging script collects dependency notices and version-specific source links in `Contents/Resources/gen/Third-Party-Notices.txt`. The latter includes links to the unmodified source of Mozilla Public License 2.0 dependencies. Keep these files when distributing a build. Review the licenses and verify the source links whenever dependencies change.

`npm test` runs isolated tests. For an optional local smoke test that reads installed skill metadata and prints counts, run the following command.

```sh
cargo test --manifest-path src-tauri/Cargo.toml this_mac -- --ignored --nocapture
# Optional online checks for the public Marketplace feeds
cargo test --manifest-path src-tauri/Cargo.toml live_ -- --ignored --nocapture
```

### Windows build

On Windows x64 with the Rust MSVC toolchain, Visual Studio C++ build tools, WebView2 and Node.js 22.12 or later, run `npm ci`, `npm test` and `npm run app`. The per-user NSIS installer is in `src-tauri/target/release/bundle/nsis/`. The Windows workflow also tests an isolated installation and launch.

Use **Ctrl K** to search. Open instructions in Notepad or reveal them in File Explorer. SkillMallow uses the Windows user profile and checks `AppData/Roaming/OpenBot/openbot.db` for compatible OpenBot workspaces. Storage on Windows reports file lengths. Only local, unlinked folders can be moved to the Recycle Bin. Linked skills stay available for inspection.

### Package a disk image

The packaging script targets Apple silicon. It was tested with macOS 27, its `diskutil image` commands, Python 3.15 and the development tools above. Use Python 3.11 or newer. From the project root after `npm ci`, run the following commands.

```sh
python3 -m venv src-tauri/target/dmg-tools
source src-tauri/target/dmg-tools/bin/activate
python3 -m pip install --require-hashes -r scripts/installer/requirements.txt
npm run dmg
```

The script rebuilds the app, draws the installer at two resolutions and mounts the compressed DMG read-only. It checks the Finder layout, Applications link, private paths, license files and signature, then compares a temporary installation with the original. It leaves Applications untouched. The DMG and SHA-256 file appear under `src-tauri/target/release/bundle/dmg/`.
