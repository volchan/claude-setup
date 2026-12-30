# Installs Volchan code on Windows, updates it, restores or removes it, without a clone and without Git Bash:
#   irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1 | iex
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1))) --uninstall
# Takes --version 0.9.0, for another version than the last one, and the options of install.ps1.
# It downloads a release into a temporary folder, checks it, runs its install.ps1, then removes the folder.
# $LASTEXITCODE is the exit code of install.ps1: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:"), 130 cancelled.

# Of a download that is cut, nothing runs: a brace is missing. The inner block keeps its names out of the session.
if ($true) {
  & {
    # The strict mode of the person would refuse a property that is not there.
    Set-StrictMode -Off; $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
    $repo = 'https://github.com/volchan/volchan-code'
    $start = 'https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1'
    # Nothing else may go in an address, a path or a command.
    $isVersion = '\A[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?\z'

    # False when there is no such file.
    function Get-File($address, $file) {
      try { $answer = Invoke-WebRequest -UseBasicParsing -Uri $address -OutFile $file -PassThru } catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return $false }
        # Windows PowerShell says so for the 404 of GitHub too.
        $or = if ($_.Exception.Status -eq 'ConnectionClosed') { " Or this version does not exist: see $repo/releases" }
        throw "could not download ${address}: $($_.Exception.Message)$or"
      }
      # Windows PowerShell also follows a redirection that leaves HTTPS.
      $end = $answer.BaseResponse.ResponseUri; if (-not $end) { $end = $answer.BaseResponse.RequestMessage.RequestUri }
      if ($end.Scheme -ne 'https') { throw "$address does not stay on HTTPS. Nothing was installed" }
      $true
    }

    $tmp = $null; $code = 1
    try {
      if ($env:OS -ne 'Windows_NT') { throw "this script is for Windows. Here, run: curl -fsSL $($start -replace 'ps1$', 'sh') | sh" }
      # Takes --version out of the options, whose order stays.
      $version = ''; $options = @()
      for ($i = 0; $i -lt $args.Count; $i++) {
        # --take model,theme comes as a list.
        $option = $args[$i] -join ','
        if ($option -eq '--version') { $i++; $version = [string]$args[$i] }
        elseif ($option -like '--version=*') { $version = $option.Substring(10) }
        else { $options += $option; continue }
        $version = $version -replace '^v', ''
        if ($version -notmatch $isVersion) { throw '--version needs a version, such as 0.9.0' }
      }
      $tar = "$env:SystemRoot\System32\tar.exe"
      if (-not (Test-Path $tar)) { throw 'ACTION: update Windows: this needs its tar, which comes with Windows 10 1803 and later. Then run the same command again' }

      # Only this user can open it, wherever TEMP is. It is made with these rights: changed later, it would keep some of those it was made with.
      $new = [IO.DirectoryInfo](Join-Path ([IO.Path]::GetTempPath()) "volchan-code-$([guid]::NewGuid())")
      $rights = New-Object Security.AccessControl.DirectorySecurity
      $rights.SetSecurityDescriptorSddlForm("D:P(A;OICI;FA;;;$([Security.Principal.WindowsIdentity]::GetCurrent().User))")
      if ($PSVersionTable.PSEdition -eq 'Core') { [IO.FileSystemAclExtensions]::Create($new, $rights) } else { $new.Create($rights) }
      $tmp = $new.FullName

      # SHA256SUMS names the archive, so the version too: both files are then of the same release.
      if ($version) { $from = "$repo/releases/download/v$version" } else { $from = "$repo/releases/latest/download" }
      if (-not (Get-File "$from/SHA256SUMS" "$tmp\SHA256SUMS")) {
        if ($version) { throw "there is no version $version. Those there are: $repo/releases" }
        throw "no version is published yet. Until then, clone $repo and follow its README"
      }
      $sum, $archive = ([IO.File]::ReadAllText("$tmp\SHA256SUMS") -split "`n")[0].Trim() -split ' +'
      $found = "$archive" -replace '^volchan-code-|\.tar\.gz$', ''
      if ("$sum" -notmatch '\A[0-9a-f]{64}\z' -or $found -notmatch $isVersion -or $archive -ne "volchan-code-$found.tar.gz" -or ($version -and $version -ne $found)) {
        throw "$from/SHA256SUMS is not the one of a release. Nothing was installed"
      }

      # Not in the output: --doctor prints JSON there.
      [Console]::Error.WriteLine("Volchan code ${found}: downloading")
      if (-not (Get-File "$repo/releases/download/v$found/$archive" "$tmp\$archive")) { throw "$archive is not in the release $found" }
      # Not Get-FileHash: Windows PowerShell started from PowerShell 7 does not find it.
      $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes("$tmp\$archive"))) -replace '-', ''
      if ($hash -ne $sum) { throw "$archive is damaged: its checksum is not the one of the release. Nothing was installed, run the same command again" }
      # Only files and folders, all of them in volchan-code-<version>/: no link, no path out of it.
      $names = @(& $tar -tzf "$tmp\$archive"); $isRead = $LASTEXITCODE -eq 0
      $entries = @(& $tar -tvzf "$tmp\$archive"); $isRead = $isRead -and $LASTEXITCODE -eq 0
      $odd = @($names | Where-Object { -not "$_/".StartsWith("volchan-code-$found/") -or "/$_/" -match '[\\:]|/\.\./' }) + @($entries | Where-Object { $_ -notmatch '^[-d]' -or $_ -match ' -> | link to ' })
      if (-not $isRead -or -not $names -or $odd) { throw "$archive holds something else than the files of this setup. Nothing was installed" }
      $null = New-Item -ItemType Directory "$tmp\files"
      & $tar -xzf "$tmp\$archive" -C "$tmp\files"
      if ($LASTEXITCODE) { throw "$archive could not be unpacked. Nothing was installed" }

      # The installer names this command in what it says, since there is no install.ps1 to run again. install.ps1 reads the last one.
      $env:VOLCHAN_CODE_COMMAND = "& ([scriptblock]::Create((irm $start)))"; $env:VOLCHAN_CODE_VERSION = $version
      $env:VOLCHAN_CODE_POWERSHELL = $env:VOLCHAN_CODE_COMMAND; if ($version) { $env:VOLCHAN_CODE_POWERSHELL += " --version $version" }
      # Only the installer sets these: from elsewhere, they would change its commands and its questions.
      $env:VOLCHAN_CODE_STARTED = $env:VOLCHAN_CODE_SPEAKS = $env:VOLCHAN_CODE_WITHOUT_GIT = $null
      # A program of its own: this one may not be allowed to run a script that is in a file.
      if ($PSVersionTable.PSEdition -eq 'Core') { $shell = "$PSHOME\pwsh.exe" } else { $shell = "$PSHOME\powershell.exe" }
      # What it prints as an error is no error of this script.
      $ErrorActionPreference = 'Continue'
      $run = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$tmp\files\volchan-code-$found\install.ps1") + $options
      # With `$null |` before the command, install.ps1 asks nothing: it has to get that input itself.
      if ((Get-Variable MyInvocation -Scope 1 -ValueOnly).ExpectingInput) { $null | & $shell $run } else { & $shell $run }
      $code = $LASTEXITCODE
    } catch {
      $text = $_.Exception.Message
      if ($text -like 'ACTION: *') { $text; $code = 2 } else { [Console]::Error.WriteLine("error: $text") }
    } finally {
      $env:VOLCHAN_CODE_COMMAND = $env:VOLCHAN_CODE_VERSION = $env:VOLCHAN_CODE_POWERSHELL = $null
      # In a runspace of its own: a Ctrl-C that comes now would stop this one, and leave the folder there.
      if ($tmp) {
        $cleaner = [powershell]::Create().AddScript('Remove-Item -Recurse -Force -LiteralPath $args[0] -ErrorAction SilentlyContinue').AddArgument($tmp)
        $null = $cleaner.Invoke(); $cleaner.Dispose()
      }
    }
    $global:LASTEXITCODE = $code
  } @args
  # `exit` would close the window of someone who pasted the command.
  if ($MyInvocation.MyCommand.Name -eq 'get.ps1') { exit $LASTEXITCODE }
}
