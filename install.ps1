# Installs, restores or removes this Claude Code setup on Windows, from PowerShell 5.1 or 7. Same options, questions and exit codes as
# install.sh, which is for Git Bash, macOS and Linux. Only ASCII in this file: PowerShell 5.1 reads other signs wrong.
# Usage: .\install.ps1 [options], or, where Windows refuses scripts, powershell -ExecutionPolicy Bypass -File install.ps1 [options]
# Finds Node.js, git and claude, then setup/install.mjs does the work.
# Without -Off, the strict mode of the person would apply here too.
# "Legacy" makes PowerShell 7 give arguments to a program as 5.1 does: see Format-Argument.
Set-StrictMode -Off; $ErrorActionPreference = 'Continue'; $PSNativeCommandUseErrorActionPreference = $false; $PSNativeCommandArgumentPassing = 'Legacy'
if ($env:OS -ne 'Windows_NT') { 'ACTION: run ./install.sh instead, install.ps1 is only for Windows'; exit 2 }

# --take model,theme comes as a list.
$options = @($args | ForEach-Object { $_ -join ',' })
$installs = -not ($options | Where-Object { $_ -in '--doctor', '--help', '--uninstall' -or $_ -like '--restore*' })
# Started by -File, it has no line, and a pipeline of two that is not one of the person.
$terminal = ''
if (-not [Console]::IsInputRedirected) { $terminal = if ([Console]::IsOutputRedirected -or ($MyInvocation.Line -and $MyInvocation.PipelineLength -gt 1)) { '1' } else { '2' } }

function Get-Programs($name) { @(Get-Command $name -CommandType Application -All -ErrorAction Ignore | ForEach-Object Source) }
function Select-File { $input | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1 }
function Get-Install($id, $site) { if (Get-Programs winget) { "winget install $id" } else { $site } }
# As text between quotes, also when it is empty: 5.1 drops an empty argument.
function Format-Argument($text) { '"' + ($text -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }
# How the person starts this script again. The policy of this process alone, from -ExecutionPolicy, does not count.
function Get-Starter {
  $policy = Get-ExecutionPolicy -List -ErrorAction Ignore | Where-Object { $_.Scope -ne 'Process' -and $_.ExecutionPolicy -ne 'Undefined' } | Select-Object -First 1
  if ("$($policy.ExecutionPolicy)" -in 'RemoteSigned', 'Unrestricted', 'Bypass') { '.\install.ps1' } else { 'powershell -ExecutionPolicy Bypass -File install.ps1' }
}

# What is changed here would stay in the window of the person.
$before = @($env:Path, $env:PSModulePath, $env:VOLCHAN_CODE_POWERSHELL, $env:VOLCHAN_CODE_WITHOUT_GIT)
try {
  # Started by a program that PowerShell 7 started, 5.1 looks for its own commands in the modules of 7, and does not find them.
  $env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
  # A caller that is not a file of the person, such as a download, says how to start it again.
  if (-not $env:VOLCHAN_CODE_POWERSHELL) { $env:VOLCHAN_CODE_POWERSHELL = Get-Starter }
  # Without --account, the same command is about the first account.
  $again = if ($options -like '--account*') { 'the same command' } else { $env:VOLCHAN_CODE_POWERSHELL }

  # A window opened before the install of a program does not have it on its PATH yet.
  if (-not (Get-Programs git)) {
    $git = "$env:ProgramFiles\Git\cmd\git.exe", "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe" | Select-File
    if ($git) { $env:Path += ";$(Split-Path $git)" }
  }
  $node = @(Get-Programs node | Where-Object { $_ -like '*.exe' }) + "$env:ProgramFiles\nodejs\node.exe" | Select-File
  $bin = "$env:USERPROFILE\.local\bin"
  $onPath = if (($env:Path -split ';').TrimEnd('\') -contains $bin) { '1' } else { '' }
  # Claude Code's own installer puts it in that folder, often before it is on the PATH. In WindowsApps, claude.exe can be the alias of
  # Claude Desktop: it comes last.
  $all = @(Get-Programs claude | Where-Object { $_ -match '\.(exe|cmd)$' })
  $claude = @("$bin\claude.exe") + @($all -notlike '*\WindowsApps\*') + @($all -like '*\WindowsApps\*') | Select-File
  if ($claude -eq "$bin\claude.exe" -and -not $onPath) { $env:Path += ";$bin" }

  $needs = @()
  $version = if ($node) { & $node -p process.versions.node }
  if (-not $node) {
    $how = Get-Install OpenJS.NodeJS.LTS https://nodejs.org
    $needs += @{ name = 'Node.js 18+'; how = $how; action = "install Node.js 18+ ($how)" }
  } elseif (-not ("$version" -match '^(\d+)\.' -and [int]$Matches[1] -ge 18)) {
    if (-not $version) { $version = 'broken' }
    # The command only helps when it replaces this very program.
    $how = if ($node -eq "$env:ProgramFiles\nodejs\node.exe") { Get-Install OpenJS.NodeJS.LTS https://nodejs.org } else { 'with the tool that installed it, or from https://nodejs.org' }
    $needs += @{ name = "Node.js 18+, you have $version"; how = $how; action = "update Node.js to 18+, $node is $version ($how)" }
  } else { $needs += @{ name = 'Node.js' } }
  if ($installs) {
    $how = Get-Install Git.Git https://git-scm.com
    $needs += if (Get-Programs git) { @{ name = 'git' } } else { @{ name = 'git'; how = $how; action = "install git ($how)" } }
    $how = 'irm https://claude.ai/install.ps1 | iex'
    $needs += if ($claude) { @{ name = 'Claude Code' } } else { @{ name = 'Claude Code'; how = $how; action = "install Claude Code ($how)" } }
  }
  $missing = @($needs | Where-Object { $_.how })

  # A person at a terminal who installs reads all that is missing at once.
  if ($missing -and $installs -and $terminal -eq '2' -and $options -notcontains '--dry-run') {
    Write-Host "`n  Volchan code needs more than what is here.`n"
    foreach ($need in $needs) {
      if ($need.how) { Write-Host "  $([char]0x2717) " -ForegroundColor Yellow -NoNewline; Write-Host $need.name.PadRight(30) -NoNewline; Write-Host $need.how -ForegroundColor Cyan }
      else { Write-Host "  $([char]0x2713) " -ForegroundColor Green -NoNewline; Write-Host $need.name }
    }
    Write-Host ''
    if ($missing.Count -eq 1 -and $missing[0].name -eq 'git') {
      Write-Host "  Claude Code gets most plugins with git. Without it, all the rest is installed.`n"
      if ((Read-Host '  Go on without git? [y/N]') -match '^\s*(y|yes|o|oui)\s*$') { $env:VOLCHAN_CODE_WITHOUT_GIT = $missing[0].how; $missing = @() }
    }
    if ($missing) { "ACTION: install what is marked $([char]0x2717), then run $again again. Nothing was written."; exit 2 }
  }
  if ($missing) { "ACTION: $($missing[0].action), then run $again again"; exit 2 }

  $dir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { "$env:USERPROFILE\.claude" }
  $all = @("$PSScriptRoot\setup\install.mjs", $dir, "$claude", '', $terminal, $onPath) -replace '\\', '/'
  $all = $all + $options | ForEach-Object { Format-Argument $_ }
  & $node $all
  exit $LASTEXITCODE
} finally { $env:Path, $env:PSModulePath, $env:VOLCHAN_CODE_POWERSHELL, $env:VOLCHAN_CODE_WITHOUT_GIT = $before }
