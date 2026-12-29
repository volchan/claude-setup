# Agents' tokens on Linux and WSL

The tokens are in `~/.config/agent-tokens`, one file each that only the person can read. The wrapper refuses a file that others can read.

**Say with the question**:

- Tried with made-up tokens and a false GitHub, on Debian, Ubuntu, Fedora, Arch, openSUSE and Alpine, and in WSL on Arch and Ubuntu: not
  yet with real ones.
- The token is not encrypted: a copy of the disk, a backup or an administrator can read it. It works over SSH and after a restart.
- WSL: Windows programs can read that file too, and `gh.exe` and `git.exe` keep the full login of Windows.

## WSL

- Everything is on the Linux side: the home folder, Claude Code, `gh` and `git`, none under `/mnt/` nor a Windows program. Under
  `/mnt/` a file stays readable by all, and a Windows program gets none of these settings. `agent-files.sh` stops in these cases: do not go round it.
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

`no token …, or others can read its file`: the person stores it again with the same line.

Undo, step 3: `rm ~/.config/agent-tokens/<id>`, and the same with `<board id>`.
