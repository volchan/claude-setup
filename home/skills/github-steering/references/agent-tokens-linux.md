# Agents' tokens on Linux and WSL

The tokens are in `~/.config/agent-tokens`, one file each that only the person can read. The wrapper refuses a file that others can read.

**Say with the question**:

- Tried with made-up tokens and a false GitHub, on Debian, Ubuntu, Fedora, Arch, openSUSE and Alpine, and in WSL on Arch and Ubuntu: not
  yet with real ones.
- The token is not encrypted: a copy of the disk, a backup or an administrator can read it. It works over SSH and after a restart.
- WSL: Windows programs can read that file too, and `gh.exe` and `git.exe` keep the full login of Windows.

## WSL

- Everything is on the Linux side: the home folder, Claude Code, `gh` and `git`, none under `/mnt/` nor a Windows program. Under
  `/mnt/` a file stays readable by all, and a Windows program gets none of these settings. `agent-files.sh` stops for the
  folders, `gh` and `git`: do not go round it. It does not look at Claude Code.
- Claude started in Windows on a folder of `\\wsl.localhost`: not supported, start it inside WSL.
- A repository under `/mnt/c` has one `settings.local.json` for both sides: set up one side only.
- The hook also sets `WSLENV`, so that a `gh.exe` or `git.exe` typed by mistake gets the false login instead of the full one.

## Storing them (part 2)

It asks for the token, shows nothing, and says `Stored.` or why not. It needs a terminal, so you cannot run it.

```sh
"<D>/bin/store-token" "<id>"
"<D>/bin/store-token" "<board id>"
```

## Later

`<D>/bin/gh` names `secret-tool`: made by an older version of this skill, it still works. To change it, part 1 again in a terminal outside
Claude, store the tokens as above, then `secret-tool clear service "<id>"`, and the same with `"<board id>"` if no other project uses it.

`no token …, or others can read its file`: the person stores it again with the same line.

Undo, step 3: `rm ~/.config/agent-tokens/<id>`, and the same with `<board id>`.
