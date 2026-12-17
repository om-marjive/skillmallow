# Skill Shelf

A local, read-only macOS inventory for Codex, Claude Code, Antigravity and OpenBot. Rust handles discovery and parsing. Tauri hosts the React interface.

Open **Skill Shelf.app** on this Mac. The local Apple silicon build is ad hoc signed. It has no Developer ID signature or Apple notarization.

- Pick a character or an agent name to filter the shelf.
- Choose **Marketplace** to browse skills and apps and copy GitHub clone links.
- Use **⌘ K** to search skill names, descriptions, agents, OpenBot workspaces, source links and authors.
- Star a skill for quick access. Use **Filters** to find shared skills and disabled OpenBot assignments, or include built-ins.
- Open a skill to inspect its paths, source, assignment status and instruction excerpt. Press **Esc** to return.
- Under **Locations**, choose **Open SKILL.md** to read the full instructions in the Mac’s text editor. **Show in Finder** opens the skill folder and selects its SKILL.md.
- Select **Largest first** to sort by space on disk. Select it again for alphabetical order.
- Select **Rescan** after making changes in an agent.

## Marketplace

Choose **Skills** or **Apps**. Typing filters the current ranking locally and keeps each repository’s rank.

### Search GitHub

Press **⌘ K**, type a project name such as `ecc`, then press **Enter** or choose **Search GitHub**. Both views can find public repositories outside the rankings. For a specific project, paste `affaan-m/ecc`, `https://github.com/affaan-m/ecc` or its `.git` clone link. Direct lookups work in either view. **Esc** or **Back to rankings** clears the search and restores the previous ranking.

Name searches use up to 50 GitHub matches by name and description. If no likely skill appears, Skills also checks up to 50 matches that mention `SKILL.md` in GitHub’s index. Skill Shelf uses names, descriptions and topics to suggest results for each view, prioritizing exact names and then stars. Classification is approximate. **Show other GitHub matches** reveals the remaining repositories.

Expand a Skills result to see up to 1,000 distinct folder names containing `SKILL.md` on the default branch. A root skill uses the repo name. Skill Shelf reads the Git tree without downloading skill contents. Folder names can differ from declared skill names, and large trees may be incomplete or exceed the response size limit.

### Skills

- **Global Top 30** shows the 30 most-starred repositories in [The Skill Leaderboard catalog](https://www.skillleaderboard.com/developers).
- **Trending · 30d** ranks the same catalog by stars gained over 30 days. Only positive gains appear. **Est.** marks estimates from the source. The smaller star count is the lifetime total.
- **Trending · 24h** uses the [skills.sh daily leaderboard](https://www.skills.sh/trending). The top skill’s daily installs determine repository order. Choose **GitHub stars** to reorder this set by lifetime stars. Missing star counts appear as a dash after zero.

Expand a ranked repo to see its listed skills. Install counts cover the first batch of the [skills.sh ranking](https://www.skills.sh/). When no installs are listed for a repo, expanding it requests up to 100 skill names from The Skill Leaderboard. **In library** means a visible local skill matches both the name and repository.

### Apps

**Global Top 30** ranks active, non-fork projects from three [GitHub repository searches](https://github.com/search?type=repositories) by total stars. Skill Shelf considers up to 100 results per search across desktop, web, mobile, command-line and self-hosted software. It uses repository names and descriptions to identify apps and filter out libraries, frameworks and lists. This can miss apps or include other projects.

**Trending · 30d** and **Trending · 24h** rank apps by stars gained in the selected window. Skill Shelf combines [OSS Today](https://osstoday.dev/) with its Swift and Kotlin rankings for broader mobile coverage. Only projects tracked by these feeds can appear. Gains use the history available to the source, which can be shorter than the selected period. **≈** marks rounded gains. Expand an app to read its description and see its clone URL.

### Opening, copying and refreshing

Select **GitHub ↗** beside **Copy repo** on any skill or app to open the repository in your default browser. On narrow windows, use the **↗** button. Your search and ranking stay in place. For example, Hallmark opens at `https://github.com/Nutlope/hallmark`.

**Copy repo** copies only the GitHub HTTPS clone URL, for example `https://github.com/Nutlope/hallmark.git`. You can paste the same link into Marketplace search. Skill Shelf never runs an install command or changes your agents.

Marketplace caches public rankings for 15 minutes. **Refresh** requests fresh data. Global and monthly skills share one dated snapshot. Daily skills use public GitHub repository lookups. App rankings are cached separately for each period. If a feed fails, the last saved ranking appears with its timestamp when available. The browser preview uses sample data.

GitHub receives the submitted name or owner and repository. Switching between Skills and Apps during a GitHub search repeats the lookup for the selected view. Skill Shelf keeps search results in memory and never sends your local inventory or account token. Anonymous GitHub requests are subject to rate limits.

## Opening a specific installation

Each installation has its own file actions and **Copy path** button. A selected agent’s copies appear first. If you choose **Inspect** from a duplicate or conflict, that exact location comes first. Expand **OpenBot mirror** to access a second workspace copy when present.

File actions are available in the desktop app. They use IDs from the current scan. Skill Shelf rechecks the location and file identity before asking macOS to open it. For a linked SKILL.md, the editor opens the Markdown target and Finder selects the installed link. If a skill moved, was replaced or became unavailable, choose **Rescan**. Skill Shelf does not edit files. Changes you save in the editor affect the actual installation, including agents sharing that file.

## Storage

Cards and list rows show the space occupied by each skill’s files. The total above the cards covers all matching skills, including results below **Show more**. An agent filter limits the size to that agent’s installations. Disabled and missing-source filters also narrow the locations counted. Open a skill and expand its storage summary to compare all its visible installations by folder, including OpenBot mirrors.

On macOS, **on disk** counts the blocks allocated to regular files in decimal KB, MB or GB. **File content** uses the length of those files. The scanner includes scripts, assets, nested directories and hidden files. It reads file metadata for this measurement without opening the supporting files. It resolves a linked skill folder and a validated SKILL.md link, and skips other internal symlinks. Directory overhead, caches outside skill folders and agent databases are excluded.

The total counts a shared file once by device and inode, even when several paths or agents reference it. Independent copies use space even when their instructions match. Folder amounts can overlap. Filesystem compression, snapshots and cloned blocks affect how much space deletion would free. Incomplete scans show a warning and a lower bound or an unavailable size. A scan checks up to 100,000 entries per skill folder and 500,000 across the library.

## Library checks

Choose **Checks** beside the agent tabs. Choose an agent to see groups involving it, including the other agents in each comparison. Library search and starred filters do not hide findings. The built-in setting applies to both views.

**Duplicates** groups separate installations with byte-identical SKILL.md files by SHA-256. Links to one file count once. OpenBot workspaces using the same assigned skill ID also count once. Expand a finding to inspect its agents and paths. Scripts and other supporting files may differ. Nothing is deleted.

**Broken links** shows broken folder and manifest symlinks, missing SKILL.md files, missing OpenBot assignments or mirrors, and missing relative Markdown link and image targets inside each scanned skill. The scanner checks up to 512 distinct local targets per file. It skips external URLs, absolute paths, templates and paths above the skill directory. Unreadable files produce scan warnings.

To check an individual online source, open its skill and select **Check URL**. This sends an anonymous HTTPS HEAD request to the displayed URL on GitHub, raw.githubusercontent.com, GitLab, Bitbucket or skills.sh. It does not follow redirects. The findings include 410 responses and possible missing or private sources (404). Access restrictions, redirects and network failures remain unverified. Online results clear on rescan or restart.

**Conflicts** compares skills by name across agents and workspaces, ignoring capitalization and extra spaces. It reads `version` or `metadata.version` from SKILL.md. Labels like `v1`, `1.0` and `1.0.0` match. Prerelease and build labels stay distinct. OpenBot assignment versions are compared only for the same OpenBot skill ID, including disabled assignments.

Expand a finding to compare versions, source links, paths and the first ten characters of each SKILL.md hash. If instructions differ without a clear version difference, the app flags the contents for review. Different upstream links can indicate unrelated projects sharing a name. Skill Shelf never picks a winner or edits installed skills.

## Track a skill’s source

Open a skill and look under **Source**. A link can come from an OpenBot assignment, a matching installer record in `~/.agents/.skill-lock.json`, the skill folder’s own Git origin, or the skill’s front matter. The label identifies the evidence. A declared homepage is a clue to the upstream project, not proof of the exact download. Skill Shelf never infers an origin from an unrelated URL in the instruction text.

If there is no recorded link, choose **Filters → Missing source link** and open a skill. **Add source link** saves an HTTPS repository or website on this Mac. Use a canonical address without credentials, a query or a fragment. A custom link is marked **Saved by you**. Removing it restores the detected source. The app never contacts these URLs during a scan.

A saved link follows a physical skill folder through edits and is shared by symlink aliases. OpenBot assignments use the skill ID so the same library skill can be tracked across multiple workspaces. Separate folders with matching instructions retain their own links. Reusing a folder for a different skill can retain the prior saved link. Installing on another Mac will not transfer your saved links.

## What the count means

A card normally corresponds to one distinct SKILL.md file, grouped by SHA-256 of its contents. Two separate OpenBot assignment IDs remain separate even with identical content. A shared skill can appear in several agent totals. Built-ins are hidden initially. Availability is inferred from storage and does not prove that a runtime has loaded a skill. This is a local filesystem inventory, not a usage tracker.

| Agent | Scanned sources |
| --- | --- |
| Codex | `$CODEX_HOME/skills` (defaults to `~/.codex/skills`), the optional `.system` folder and `~/.agents/skills` |
| Claude Code | `$CLAUDE_CONFIG_DIR/skills` (defaults to `~/.claude/skills`), including linked skill directories |
| Antigravity | `~/.gemini/antigravity/skills`, `~/.gemini/config/skills`, the shared Gemini location `~/.gemini/skills`, and optional `~/.gemini/antigravity/builtin/skills` |
| OpenBot | `~/.agents/skills` and workspaces listed in the read-only `projection_agents` table. Each assignment is counted once using its lockfile, including disabled skills. Unlocked folders and optional managed skills are also scanned. |

The OpenBot adapter targets the local 0.91.1 format. When the database has no journal files, the scanner checks its size and modification time before and after a read-only query. Active databases use normal read-only SQLite access so the WAL remains visible.

The scanner discovers direct child skill directories and reads regular SKILL.md files up to 1 MiB. It skips arbitrary project folders, plugin caches, cloud accounts and archived bundles. Packed skills with additional folders may appear separately. Stars are associated with file content and may need to be reapplied after an update. The app stores stars, layout, sort order, source links and the built-in preference locally, outside the repository. It never executes skill text or edits agents.

## Development

Use a current Rust toolchain, Node.js 22.12+ and the Xcode command line tools. In this folder run the following commands.

```sh
npm ci
npm run desktop
```

`npm run app` builds a fresh application in `src-tauri/target/release/bundle/macos/`. The local build remaps Rust paths, checks the bundle for local home, project and temporary paths, and verifies the ad hoc signature. It skips notarization. The browser-only `npm run dev` uses illustrative skills. The native app gets its data from the Rust command.

`npm test` runs isolated tests. For an optional local smoke test that reads installed skill metadata and prints counts, run the following command.

```sh
cargo test --manifest-path src-tauri/Cargo.toml this_mac -- --ignored --nocapture
# Optional online checks for the public Marketplace feeds
cargo test --manifest-path src-tauri/Cargo.toml live_ -- --ignored --nocapture
```

## Version history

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

To inspect the latest changes without changing the current checkout, run `git diff v0.11.0 v0.12.0`. To restore the original code on a separate branch, start with a clean checkout and run `git switch -c restore-inventory v0.1.0`. Rebuild the app after switching versions. Return with `git switch main`.

## Credits

- [Jellico](https://jellico.vercel.app/#who) inspired the palette, typography and character switcher. The four character illustrations were drawn for Skill Shelf.
- [React Bits](https://reactbits.dev) by David Haz supplies Magnet and CountUp. The license is in `public/React-Bits-LICENSE.txt`.
- Bagel Fat One and Figtree are bundled through Fontsource. See `public/` for notices.
- The earlier interface review used [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0.
