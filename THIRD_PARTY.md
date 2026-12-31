# Third-party code

The [LICENSE](LICENSE) of this repository does not replace the licences below.

## claude-hud

- Files: `home/statusline/hud/` (`transcript.js`, `claude-config-dir.js`)
- Origin: <https://github.com/jarrodwatts/claude-hud>
- Version: `dist/` at commit `5d29a1f7a3` (after the 0.1.0 tag), unchanged except for line endings, an added `package.json` (`"type": "module"`), owner-only rights on the cache files, `CLAUDE_CONFIG_DIR` taken as is, background agents and repeated log entries read as current Claude Code writes them, and transcript lines ended by a line feed only
- Licence: MIT, `Copyright (c) 2026 Jarrod Watts`, full text in [`home/statusline/hud/LICENSE`](home/statusline/hud/LICENSE)

## tech-debt-audit

- Files: `home/skills/tech-debt-audit/SKILL.md`
- Origin: <https://github.com/ksimback/tech-debt-skill>
- Version: commit `5a15c1ca4a`, adapted: the documentation for people is removed, a line naming the origin added and the task tools
  have their names of today
- Licence: MIT, as stated in the upstream README and at the end of the skill, full text in
  [`home/skills/tech-debt-audit/LICENSE`](home/skills/tech-debt-audit/LICENSE). Upstream publishes no `LICENSE` file and
  no copyright line; the author is the GitHub user `ksimback`.

## Gruvbox

- Files: `home/themes/volchan-gruvbox.json`
- Origin: <https://github.com/morhetz/gruvbox>, by Pavel Pertsev
- Version: colours of commit `ef8864bb42`, adapted: many are changed for the contrast, and the roles in Claude Code are chosen here
- Licence: MIT/X11, as stated in the upstream README and `package.json`. Upstream publishes no licence file and no copyright line.
  Its text is the one [below](#nord), from "Permission is hereby granted"

## Nord

- Files: `home/themes/volchan-nord.json`
- Origin: <https://github.com/nordtheme/nord>, by Sven Greb
- Version: colours of commit `1cef716054`, adapted: many are changed for the contrast, and the roles in Claude Code are chosen here
- Licence: MIT

  > MIT License (MIT)
  >
  > Copyright (c) 2016-present Sven Greb <development@svengreb.de> (https://www.svengreb.de)
  >
  > Permission is hereby granted, free of charge, to any person obtaining a copy
  > of this software and associated documentation files (the "Software"), to deal
  > in the Software without restriction, including without limitation the rights
  > to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  > copies of the Software, and to permit persons to whom the Software is
  > furnished to do so, subject to the following conditions:
  >
  > The above copyright notice and this permission notice shall be included in all
  > copies or substantial portions of the Software.
  >
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  > IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  > FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  > AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  > LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  > OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  > SOFTWARE.
