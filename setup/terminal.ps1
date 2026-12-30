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

    $folder = "$env:USERPROFILE\.local\share\volchan-code"
    if ([IO.File]::ReadAllText("$folder\due") -notmatch '\A(\d{1,12}) (\d{1,12})\s*\z') { return }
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

    # Not in the folder of the person, nor from an entry of PATH that depends on it: a file there can choose another node.
    $node = @("$env:Path" -split ';' -match '^([a-z]:|\\)[\\/]') + "$env:ProgramFiles\nodejs" | ForEach-Object { "$_\node.exe" } | Where-Object { [IO.File]::Exists($_) } | Select-Object -First 1
    $script = "$folder\volchan-terminal.mjs"
    if (-not $node) { return }
    $before = $global:LASTEXITCODE
    Push-Location "$env:SystemDrive\"
    try {
      if (-not $asks) { Start-Process -FilePath $node -ArgumentList "`"$script`" look" -WindowStyle Hidden; return }

      # Started from another shell or program of the same window.
      $parent = Get-Process -Id (Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -Property ParentProcessId).ParentProcessId -ErrorAction Ignore
      if ($parent.Name -match '^(powershell|pwsh|cmd|bash|sh|zsh|nu|node|claude|python\d*)$') { return }
      $text = & $node $script ask 2>$null
      if (-not $text) { return }
      $says, $question, $notRun = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($text)) -split "`n"
      # Something typed already is for the prompt.
      if ([Console]::KeyAvailable) { Write-Host $says; return }
      Write-Host "$says $question " -NoNewline
      # Key by key: Ctrl-C is a no here, and would else end the profile of the person.
      $answer = ''
      while ($true) {
        $sign = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown,AllowCtrlC').Character; $number = [int]$sign
        if ($number -eq 13) { break }
        if ($number -eq 3) { $answer = ''; break }
        if ($number -eq 8 -and $answer) { $answer = $answer.Substring(0, $answer.Length - 1); Write-Host "`b `b" -NoNewline }
        if ($number -ge 32 -and $number -ne 127) { $answer += $sign; Write-Host $sign -NoNewline }
      }
      Write-Host ''
      $answer = $answer.Trim()
      if ($answer -match '^(y|yes|o|oui)$') { & $node $script update "$PSHOME\$(if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh.exe' } else { 'powershell.exe' })" }
      elseif ($answer -and $answer -notmatch '^(n|no|non)$') { Write-Host "$notRun $answer" }
    } finally { Pop-Location; $global:LASTEXITCODE = $before }
  } catch {}
}
