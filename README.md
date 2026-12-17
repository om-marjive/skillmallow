# Skill Shelf

A local, read-only macOS inventory for Codex, Claude Code, Antigravity and OpenBot. Rust handles discovery and parsing. Tauri hosts the React interface.

Open **Skill Shelf.app** on this Mac. The local Apple silicon build is ad hoc signed. It has no Developer ID signature or Apple notarization.

- Pick a character or an agent name to filter the shelf.
- Use **⌘ K** to search skill names, descriptions, agents and OpenBot workspaces.
- Star a skill for quick access. Use **Filters** to find shared skills and disabled OpenBot assignments, or include built-ins.
- Open a skill to inspect its paths, source, assignment status and instruction excerpt. Press **Esc** to return.
- Select **Rescan** after making changes in an agent.

## What the count means

A card normally corresponds to one distinct SKILL.md file, grouped by SHA-256 of its contents. Two separate OpenBot assignment IDs remain separate even with identical content. A shared skill can appear in several agent totals. Built-ins are hidden initially. Availability is inferred from storage and does not prove that a runtime has loaded a skill. This is a local filesystem inventory, not a usage tracker.

| Agent | Scanned sources |
| --- | --- |
| Codex | `$CODEX_HOME/skills` (defaults to `~/.codex/skills`), the optional `.system` folder and `~/.agents/skills` |
| Claude Code | `$CLAUDE_CONFIG_DIR/skills` (defaults to `~/.claude/skills`), including linked skill directories |
| Antigravity | `~/.gemini/antigravity/skills`, `~/.gemini/config/skills`, the shared Gemini location `~/.gemini/skills`, and optional `~/.gemini/antigravity/builtin/skills` |
| OpenBot | `~/.agents/skills` and workspaces listed in the read-only `projection_agents` table. Each assignment is counted once using its lockfile, including disabled skills. Unlocked folders and optional managed skills are also scanned. |

The OpenBot adapter targets the local 0.91.1 format. When the database has no journal files, the scanner checks its size and modification time before and after a read-only query. Active databases use normal read-only SQLite access so the WAL remains visible.

The scanner reads direct child skill directories and regular SKILL.md files up to 1 MiB. It skips arbitrary project folders, plugin caches, cloud accounts, archived bundles and auxiliary files. Packed skills with additional folders may appear separately. Stars are associated with file content and may need to be reapplied after an update. The app stores stars, layout and the built-in preference locally. It never executes skill text or edits agents.

## Development

Use a current Rust toolchain, Node.js 22.12+ and the Xcode command line tools. In this folder run the following commands.

```sh
npm ci
npm run desktop
```

`npm run app` builds a fresh application in `src-tauri/target/release/bundle/macos/`. The browser-only `npm run dev` uses illustrative skills. The native app gets its data from the Rust command.

`npm test` runs isolated tests. For an optional local smoke test that reads installed skill metadata and prints counts, run the following command.

```sh
cargo test --manifest-path src-tauri/Cargo.toml this_mac -- --ignored --nocapture
```

## Credits

- [Jellico](https://jellico.vercel.app/#who) inspired the palette, typography and character switcher. The four character illustrations were drawn for Skill Shelf.
- [React Bits](https://reactbits.dev) by David Haz supplies Magnet and CountUp. The license is in `public/React-Bits-LICENSE.txt`.
- Bagel Fat One and Figtree are bundled through Fontsource. See `public/` for notices.
- The earlier interface review used [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, CC BY 4.0.
