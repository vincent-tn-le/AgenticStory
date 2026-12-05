# Apply Mode A hooks into a Cosmic checkout on Windows.
param(
  [Parameter(Mandatory = $true)]
  [string]$CosmicPath
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Server = Join-Path $CosmicPath "src\main\java\net\server\Server.java"
if (-not (Test-Path $Server)) {
  throw "Not a Cosmic tree: missing $Server"
}

$Dest = Join-Path $CosmicPath "src\main\java\agent\modea"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item -Force (Join-Path $Root "src\main\java\agent\modea\*.java") $Dest
Write-Host "Copied Mode A Java sources -> $Dest"

$src = Get-Content -Raw -Path $Server
if ($src -match "agent\.modea\.AgentControlPlane\.start") {
  Write-Host "Server.java already has Mode A start hook — skipping patch."
} else {
  $needle = '        log.info("Cosmic is now online after {} ms.", initDuration.toMillis());'
  if ($src -notlike "*$needle*") {
    throw "Could not find Cosmic online log line to patch after"
  }
  $snippet = (Get-Content -Raw (Join-Path $Root "patches\Server.java.snippet.txt")).TrimEnd()
  $insertion = "$needle`r`n`r`n$snippet`r`n"
  $src2 = $src.Replace($needle, $insertion)
  # Prefer LF to match Cosmic; if Replace failed with CRLF mismatch, try CRLF needle
  if ($src2 -eq $src) {
    $needleCrlf = $needle -replace "`n", "`r`n"
    if ($src.Contains($needle + "`r`n") -or $src.Contains($needle + "`n")) {
      # fallback: regex insert after online log
      $src2 = [regex]::Replace(
        $src,
        '(log\.info\("Cosmic is now online after \{\} ms\.", initDuration\.toMillis\(\)\);\r?\n)',
        "`$1`r`n$snippet`r`n",
        1
      )
    }
  }
  if ($src2 -eq $src -or $src2 -notmatch "AgentControlPlane\.start") {
    throw "Failed to patch Server.java"
  }
  Set-Content -Path $Server -Value $src2 -NoNewline
  Write-Host "Patched Server.java"
}

Write-Host ""
Write-Host "Done. Rebuild Cosmic (docker compose up --build, or .\mvnw.cmd package / IDE)."
Write-Host "Then: curl http://127.0.0.1:8765/health"
