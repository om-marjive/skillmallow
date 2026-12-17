<p align="center">
  <img src="src-tauri/icons/icon.png" width="112" alt="">
</p>

<h1 align="center">SkillMallow</h1>

<p align="center">
  <strong>See which skills your coding agents share and where their copies differ.</strong><br>
  A read-only macOS library for Codex, Claude Code, Antigravity and OpenBot.
</p>

<p align="center">
  <strong><a href="https://github.com/om-marjive/skillmallow/releases/download/v0.13.0/SkillMallow-0.13.0-arm64.dmg">Download for Apple silicon ↓</a></strong><br>
  <sub>v0.13.0 beta · DMG · Not notarized · <a href="https://github.com/om-marjive/skillmallow/releases/tag/v0.13.0">Release notes and checksum</a></sub>
</p>

<p align="center">
  <a href="#get-started">Get started</a> &nbsp;·&nbsp;
  <a href="#compare-copies">Compare copies</a> &nbsp;·&nbsp;
  <a href="#discover-skills-and-apps">Marketplace</a> &nbsp;·&nbsp;
  <a href="#privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="docs/guide.md">User guide</a> &nbsp;·&nbsp;
  <a href="#credits-and-licensing">License</a>
</p>

![SkillMallow library showing sample skills, disk usage, agent labels and version differences](docs/images/library.png)

<p align="center"><sub>All previews use sample data. Marketplace counts and rankings are illustrative.</sub></p>

## Get started

1. [Download the Mac beta](https://github.com/om-marjive/skillmallow/releases/download/v0.13.0/SkillMallow-0.13.0-arm64.dmg) on an Apple silicon Mac (M series).
2. Open the DMG and drag **SkillMallow** onto **Applications**.
3. Eject the disk image and launch **SkillMallow** from Applications.

**First launch** — This beta uses an ad hoc signature and has no Apple notarization. macOS may block it. See [how to verify the download](docs/guide.md#verify-the-download) and [Apple’s guidance](https://support.apple.com/en-us/102445) before opening it.

### Build from source

With the Xcode Command Line Tools, a current stable Rust toolchain and Node.js 22.12 or later installed, run these commands.

```sh
git clone https://github.com/om-marjive/skillmallow.git
cd skillmallow
npm ci
npm run desktop
```

Prefer to explore with sample skills first? Run `npm run dev` instead of `npm run desktop` and open the local URL printed by Vite. The browser preview uses demo records and skips the Mac scan.

To build a standalone copy, run `npm run app`. Find **SkillMallow.app** in `src-tauri/target/release/bundle/macos/`. See [packaging a disk image](docs/guide.md#package-a-disk-image) to build the installer.

## Find a skill

Press **⌘ K** and type a name, author or repository. Select an agent to narrow the results. Open any card to see each installation, read its instructions or reveal the exact folder in Finder.

| When you want to… | Choose |
| --- | --- |
| Find a skill you use in several agents | **Filters → Shared across agents** |
| Trace a skill back to its repository | **Source** on the skill’s detail page |
| See what takes up space | **Largest first**, then expand a skill’s storage breakdown |
| Pick up a new installation | **Rescan** |

## Compare copies

In this example, Codex has version 2.0.0 of `review-pr` and Antigravity has 1.3.0. **Checks → Conflicts** puts both paths together. Use **Inspect** to see the instructions before deciding which copy to keep.

![A sample version conflict with two installations of review-pr and an Inspect button for each](docs/images/checks.png)

The **Checks** view also groups identical instructions and flags broken links. Linked folders that point at one physical file count once. [How SkillMallow compares installations](docs/guide.md#library-checks)

## Discover skills and apps

Browse the Global Top 30 and the 30-day or 24-hour trends. Typing filters the current ranking. To go beyond it, enter a name like `ecc` or paste a GitHub link and press **Enter**.

![The dark Marketplace view groups sample GitHub projects by repository with stars, Copy repo and GitHub buttons](docs/images/market.png)

Expand a skill repository to see its skill names. **Copy repo** copies the HTTPS clone link ending in `.git`. **GitHub ↗** opens the project in your browser. [Ranking sources and search limits](docs/guide.md#marketplace)

## Privacy

- **On your Mac** — SkillMallow reads local skill files and OpenBot workspace metadata. It keeps the inventory on your device and never runs skill instructions, installs packages for agents or deletes their files.
- **Online** — Opening Marketplace can fetch public rankings. Submitting a search sends the query or repository name to GitHub. **Check URL** contacts the displayed source host only when you select it. [Network activity and stored data](SECURITY.md#data-handling)

## Project notes

Rust handles scanning and validation. Tauri hosts the React interface. See the [development guide](docs/guide.md#development), [version history](CHANGELOG.md) and [security notes](SECURITY.md).

### Credits and licensing

SkillMallow’s original code is available under the [MIT License](LICENSE). Keep the copyright and license notice with copies and substantial portions of the code. Third-party code, fonts and other assets retain their own terms.

The four mascots were drawn for SkillMallow. [Jellico](https://jellico.vercel.app/#who) inspired the color palette and character switcher. [React Bits](https://reactbits.dev) by David Haz supplies Magnet and CountUp under its [own terms](public/React-Bits-LICENSE.txt). [Bagel Fat One](public/Bagel-Fat-One-LICENSE.txt) and [Figtree](public/Figtree-LICENSE.txt) are bundled through Fontsource. See also the notices for [Motion](public/Motion-LICENSE.txt) and [React](public/React-LICENSE.txt).

Keep the React Bits notice with the app. Its terms allow integration in an application and restrict distributing or selling the components themselves. The interface review used [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

SkillMallow is an independent project. Product names identify compatible tools and data sources. Their owners do not sponsor or endorse this app. Each project listed in Marketplace has its own terms. Check its license and review its instructions before using it.
