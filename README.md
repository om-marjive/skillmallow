<p align="center">
  <img src="src-tauri/icons/icon.png" width="112" alt="">
</p>

<h1 align="center">SkillMallow</h1>

<p align="center">
  <strong>Find your installed skills across Codex, Claude Code, Antigravity and OpenBot.</strong><br>
  Search your library or discover new skills and apps in the Marketplace.
</p>

<p align="center">
  <strong><a href="https://github.com/om-marjive/skillmallow/releases/download/v0.15.0/SkillMallow-0.15.0-arm64.dmg">Download for Mac (Apple silicon) ↓</a></strong>
  &nbsp; · &nbsp;
  <strong><a href="https://github.com/om-marjive/skillmallow/releases/download/v0.15.0/SkillMallow-0.15.0-windows-x64-setup.exe">Download for Windows (x64) ↓</a></strong>
</p>

<p align="center">
  <a href="https://github.com/om-marjive/skillmallow/releases/download/v0.15.0/SkillMallow-demo.mp4">
    <img src="docs/images/skillmallow-demo.jpg" width="800" alt="Download the 25-second SkillMallow demo showing library search and the Marketplace"><br>
    <strong>SkillMallow in 25 seconds · Download the demo (MP4, 6 MB)</strong>
  </a>
</p>

<p align="center">
  <a href="#get-started">Get started</a> &nbsp;·&nbsp;
  <a href="#find-a-skill">Find a skill</a> &nbsp;·&nbsp;
  <a href="#compare-copies">Compare copies</a> &nbsp;·&nbsp;
  <a href="#discover-skills-and-apps">Marketplace</a> &nbsp;·&nbsp;
  <a href="#privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="docs/guide.md">User guide</a> &nbsp;·&nbsp;
  <a href="#credits-and-licensing">License</a>
</p>

<p align="center"><sub>All previews use sample data. Marketplace counts and rankings are illustrative.</sub></p>

## Get started

### Mac · Apple silicon

1. [Download SkillMallow](https://github.com/om-marjive/skillmallow/releases/download/v0.15.0/SkillMallow-0.15.0-arm64.dmg) on an Apple silicon Mac.
2. Open the DMG and drag **SkillMallow** into **Applications**.
3. Eject the disk image and open **SkillMallow** from Applications.

### Windows · Intel and AMD x64

1. [Download the Windows installer](https://github.com/om-marjive/skillmallow/releases/download/v0.15.0/SkillMallow-0.15.0-windows-x64-setup.exe).
2. Run the setup file and follow the prompts.
3. Open **SkillMallow** from the Start menu.

### Build from source

Install a current stable Rust toolchain and Node.js 22.12 or later. On Mac, add the Xcode Command Line Tools. On Windows, see the [Windows build requirements](docs/guide.md#windows-build).

```sh
git clone https://github.com/om-marjive/skillmallow.git
cd skillmallow
npm ci
npm run desktop
```

Prefer to explore with sample skills first? Run `npm run dev` instead of `npm run desktop` and open the local URL printed by Vite. The browser preview uses demo records and skips the local scan.

To build a standalone copy, run `npm run app`. On Windows, find the setup file in `src-tauri/target/release/bundle/nsis/`. On Mac, find **SkillMallow.app** in `src-tauri/target/release/bundle/macos/`. See [packaging a disk image](docs/guide.md#package-a-disk-image) to build the installer.

## Find a skill

Press **⌘ K** on Mac or **Ctrl K** on Windows and type a name, author or repository. Select an agent to narrow the results. Open any card to see each installation, read its instructions or reveal the exact folder in Finder or File Explorer.

![SkillMallow library showing sample skills, disk usage, agent labels and version differences](docs/images/library.png)

To remove a copy, choose **Uninstall** beside its location and confirm the move to Trash or the Recycle Bin. Removing a shared folder affects every agent that reads it. [Which copies can I remove?](docs/guide.md#uninstall-a-skill)

| When you want to… | Choose |
| --- | --- |
| Find a skill you use in several agents | **Filters → Shared across agents** |
| Trace a skill back to its repository | **Source** on the skill’s detail page |
| See what takes up space | **Largest first**, then expand a skill’s storage breakdown |
| Pick up a new installation | **Rescan** |
| Pause a skill without losing files | [Disable or enable a copy](docs/guide.md#disable-or-enable-a-copy) |
| Review a newer GitHub revision | [Check for updates](docs/guide.md#update-a-skill) on an active copy installed by SkillMallow |
| Look for risky instructions or scripts | [Checks → Security → Scan skills](docs/guide.md#review-security) |
| Estimate context use | Expand the [token estimate](docs/guide.md#token-estimates) in a skill |

## Compare copies

In this example, Codex has version 2.0.0 of `review-pr` and Antigravity has 1.3.0. **Checks → Conflicts** puts both paths together. Use **Inspect** to see the instructions before deciding which copy to keep.

![A sample version conflict with two installations of review-pr and an Inspect button for each](docs/images/checks.png)

The **Checks** view also groups identical instructions and flags broken links. Linked folders that point at one physical file count once. [How SkillMallow compares installations](docs/guide.md#library-checks)

## Discover skills and apps

Browse the Global Top 30 and the 30-day or 24-hour trends. Typing filters the current ranking. To go beyond it, enter a name like `ecc` or paste a GitHub link and press **Enter**.

![The dark Marketplace view groups sample GitHub projects by repository with stars, Copy repo and GitHub buttons](docs/images/market.png)

Expand a repository in **Skills** and choose **Install** beside a skill. Review the instructions, included files and destination, then confirm. [How skill installation works](docs/guide.md#install-a-skill)

**Copy repo** copies the HTTPS clone link ending in `.git`. **GitHub ↗** opens the project in your browser. [Ranking sources and search limits](docs/guide.md#marketplace)

## Privacy

- **On your device** — SkillMallow reads local skill files and OpenBot workspace metadata. Scans keep the inventory on your device. Install and uninstall actions require confirmation. SkillMallow never runs downloaded instructions or scripts.
- **Online** — Opening Marketplace can fetch public rankings. Submitting a search sends the query or repository name to GitHub. Installs and skill updates use GitHub. Token estimates and security scans run locally. **Check URL** contacts the displayed source host only when you select it. [Network activity and stored data](SECURITY.md#data-handling)

## Project notes

Rust handles scanning and validation. Tauri hosts the React interface. See the [development guide](docs/guide.md#development), [version history](CHANGELOG.md) and [security notes](SECURITY.md).

### Credits and licensing

SkillMallow’s original code is available under the [MIT License](LICENSE). Keep the copyright and license notice with copies and substantial portions of the code. Third-party code, fonts and other assets retain their own terms.

The demo uses an excerpt of “Happy Beats / Business Moves, Vol. 1” by [Sascha Ende, ende.app](https://ende.app/en) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We adjusted the volume, added fades and mixed in sound effects.

The four mascots were drawn for SkillMallow. [Jellico](https://jellico.vercel.app/#who) inspired the color palette and character switcher. [React Bits](https://reactbits.dev) by David Haz supplies Magnet and CountUp under its [own terms](public/React-Bits-LICENSE.txt). [Bagel Fat One](public/Bagel-Fat-One-LICENSE.txt) and [Figtree](public/Figtree-LICENSE.txt) are bundled through Fontsource. See also the notices for [Motion](public/Motion-LICENSE.txt) and [React](public/React-LICENSE.txt).

Keep the React Bits notice with the app. Its terms allow integration in an application and restrict distributing or selling the components themselves. The interface review used [Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

SkillMallow is an independent project. Product names identify compatible tools and data sources. Their owners do not sponsor or endorse this app. Each project listed in Marketplace has its own terms. Check its license and review its instructions before using it.
