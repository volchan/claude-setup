# Agents' tokens on Windows

The tokens are files encrypted by Windows for this account (DPAPI). A small `gh.exe`, compiled here with what Windows already has,
stands in front of the real one. Nothing to install, no administrator right. A project inside WSL: `agent-tokens-linux.md` instead.

**Say with the question**:

- Tried on one Windows 11 with made-up tokens, never against GitHub: not yet with real ones.
- The settings hold a copy of `PATH`: a tool installed later is not seen in this project until that copy is made again.
- The Claude desktop app probably ignores that `PATH`: `gh` would then answer 401, and git still work. Not tried. Use the terminal.
- Smart App Control or a rule of a company may refuse a program compiled here. Not tried.

## The files (part 1)

`<D>` is `%USERPROFILE%\.config\<id>`. Put this in a `.ps1` file of the temp folder and run it in the PowerShell tool, whose `PATH` it
copies, with `powershell -NoProfile -ExecutionPolicy Bypass -File <file>`: Windows PowerShell 5.1, since PowerShell 7 cannot compile a
program. Fill in `<id>`, `<owner>` and `<S>` only: it replaces the `<D>` and `<gh>` of the templates itself.

```powershell
$ErrorActionPreference = 'Stop'
$S = "<S>"; $D = "$env:USERPROFILE\.config\<id>"; $gh = (Get-Command gh.exe).Source
if ($gh -like '*\.config\*-agents\*') { throw 'gh is already the one of a project here: start again in a terminal outside Claude' }
if ("$D$gh" -match '[''$&`]') { throw "not supported, a path holds ', `$, & or a backquote: $D, $gh" }
New-Item -ItemType Directory -Force "$D\bin", "$D\gh" | Out-Null
Set-Content "$D\gh\config.yml" 'version: 1'
Set-Content "$D\gh\hosts.yml" "github.com:`n    user: <owner>`n    oauth_token: use-the-wrapper`n    git_protocol: https"
$source = [IO.File]::ReadAllText("$S\agent-gh.cs").Replace('<gh>', $gh)
Add-Type -TypeDefinition $source -ReferencedAssemblies System.Security -OutputAssembly "$D\bin\gh.exe" -OutputType ConsoleApplication
# No hook: what a hook sets does not reach the PowerShell tool when it holds a path. PATH in env reaches both tools
$settings = [IO.File]::ReadAllText("$S\agent-settings.json").Replace('<D>/bin/gh', '<D>/bin/gh.exe').Replace('<D>', $D.Replace('\', '/')).Replace('<repo-owner>', '<owner>') | ConvertFrom-Json
$settings.PSObject.Properties.Remove('hooks')
$settings.env | Add-Member -NotePropertyName PATH -NotePropertyValue "$D\bin;$env:PATH"
[IO.File]::WriteAllText("$D\settings.local.json", ($settings | ConvertTo-Json -Depth 5))
# Only with a board token
Copy-Item "$D\bin\gh.exe" "$D\bin\gh-board.exe"
```

`<S>` holds an accent: PowerShell 5.1 reads it wrong in that file, so start it with `$env:USERPROFILE`. After an
error, run it again once the cause is gone.

## Storing them (part 2)

In PowerShell. The first line of each pair asks for the token and shows stars. The second says `True` for a well-formed token. `False`:
store it again.

```powershell
Read-Host 'token' -AsSecureString | ConvertFrom-SecureString | Set-Content "$env:USERPROFILE\.config\<id>\repo.token"
[Net.NetworkCredential]::new('', (Get-Content "$env:USERPROFILE\.config\<id>\repo.token" | ConvertTo-SecureString)).Password -cmatch '^github_pat_[A-Za-z0-9_]{82}$'
Read-Host 'token' -AsSecureString | ConvertFrom-SecureString | Set-Content "$env:USERPROFILE\.config\<id>\board.token"
[Net.NetworkCredential]::new('', (Get-Content "$env:USERPROFILE\.config\<id>\board.token" | ConvertTo-SecureString)).Password -cmatch '^ghp_[A-Za-z0-9]{36}$'
```

`<board id>` is not used here. A board token that serves several projects: copy `board.token` from the other project's folder.

## The switch and the checks (parts 3 and 4)

Keep `<D>\settings.local.json` in UTF-8 without a byte order mark when you merge.

```powershell
New-Item -ItemType Directory -Force "<main checkout>\.claude" | Out-Null; Copy-Item "<D>\settings.local.json" "<main checkout>\.claude\settings.local.json"
```

Part 4 in the Bash tool, where `command -v gh` writes `<D>` as `/c/Users/…`. Then in the PowerShell tool: `(Get-Command gh).Source`
prints `<D>\bin\gh.exe`. No window asks for a GitHub login at any step.

## Later

- `TEAM.md`, with the rest of part 6: Windows PowerShell 5.1 breaks an argument that holds `"`, so use the Bash tool for the commands
  above, and `--body-file` for a text.
- `no usable token`: the person stores it again. So it is when an administrator resets the password of the Windows account.
- A tool installed later is not found in this project: in `PATH` of `.claude/settings.local.json`, put after `<D>\bin;` what
  `$env:PATH` prints in a new terminal outside Claude, each `\` doubled. In a session of this project, it prints the old copy.
- Undo: `PATH` is one of the `env` keys to remove. Step 3: the tokens went with `<D>`.
