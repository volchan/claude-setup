# Volchan code: asks about a newer version when a PowerShell window opens. The installer made this file, and removes it.
# The profile reads it, so nothing here may fail or wait. Most of the time it reads the file "due": the time of the next lookup, and of the next
# question or 0. Only then node starts. No answer comes from the network here. Only ASCII: PowerShell 5.1 reads other signs wrong.
& {
  Set-StrictMode -Off
  try {
    # Not for a shell that a program starts: one command, an editor, an agent, a script.
    if ($Host.Name -ne 'ConsoleHost' -or $ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { return }
    if ([Console]::IsInputRedirected -or [Console]::IsOutputRedirected -or $env:TERM -eq 'dumb') { return }
    if ("$env:CLAUDECODE$env:AI_AGENT$env:AGENT$env:CODEX_CI$env:CURSOR_AGENT$env:GEMINI_CLI$env:OPENCODE$env:CLINE_ACTIVE$env:CI") { return }
    if ("$env:VOLCHAN_CODE_NO_VERSION_CHECK$env:CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC" -or $__revive) { return }

    $all = [IO.File]::ReadAllLines("$env:USERPROFILE\.local\share\volchan-code\due")
    if ($all[0] -notmatch '\A(\d{1,12}) (\d{1,12})\z') { return }
    $look = [long]$Matches[1]; $ask = [long]$Matches[2]; $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $asks = $ask -gt 0 -and $now -ge $ask
    # More than a day ahead, the clock was wrong.
    if (-not $asks -and $now -lt $look -and $look - $now -le 90000) { return }

    # A window that stays open after its command is one of the person. An option can be cut: -c, -noe. Some take a value.
    $options = @([Environment]::GetCommandLineArgs() | Select-Object -Skip 1)
    for ($i = 0; $i -lt $options.Count; $i++) {
      if ($options[$i] -match '^[-/]+noe') { break }
      if ($options[$i] -match '^[-/]+(ex|ep|w|v|ps|in|o|if|of|se|cu|config)') { $i++ }
      elseif ($options[$i] -match '^[-/]+(c|f|e|noni)|^[^-/]') { return }
    }

    $script = $all | Select-Object -Skip 1 | ForEach-Object { "$_/hooks/volchan-terminal.mjs" } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    $node = @(Get-Command node.exe -CommandType Application -ErrorAction Ignore | ForEach-Object Source) + "$env:ProgramFiles\nodejs\node.exe" | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $script -or -not $node) { return }
    if (-not $asks) { Start-Process -FilePath $node -ArgumentList "`"$script`" look" -WindowStyle Hidden; return }

    # Started from another shell or program of the same window. Something typed already is for the prompt.
    $parent = Get-Process -Id (Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -Property ParentProcessId).ParentProcessId -ErrorAction Ignore
    if ($parent.Name -match '^(powershell|pwsh|cmd|bash|sh|zsh|nu|node|claude|python\d*)$' -or [Console]::KeyAvailable) { return }
    $before = $global:LASTEXITCODE
    & $node $script ask "$PSHOME\$(if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh.exe' } else { 'powershell.exe' })"
    $global:LASTEXITCODE = $before
  } catch {}
}
