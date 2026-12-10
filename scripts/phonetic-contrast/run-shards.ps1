# Run inference (or scoring) for one arm as several hidden one-thread processes, one per shard.
#   pwsh run-shards.ps1 -Arm A -Stage dev -Shards 8
#   pwsh run-shards.ps1 -Arm A -Stage dev -Shards 6 -Script score
# Each shard writes a log and, when it ends, a file with its exit code, under .local/phonetic-contrast/logs/.
param(
  [Parameter(Mandatory)][ValidateSet('A', 'B')][string]$Arm,
  [Parameter(Mandatory)][ValidateSet('dev', 'heldout')][string]$Stage,
  [int]$Shards = 8,
  [ValidateSet('infer', 'score')][string]$Script = 'infer'
)
$here = $PSScriptRoot
$logs = Join-Path (Resolve-Path (Join-Path $here '..\..')) '.local\phonetic-contrast\logs'
New-Item -ItemType Directory -Force $logs | Out-Null
for ($k = 0; $k -lt $Shards; $k++) {
  $name = "$Script-$Arm-$Stage-$k-of-$Shards"
  Remove-Item (Join-Path $logs "$name.exit") -ErrorAction SilentlyContinue
  $command = "node $Script.mjs $Arm $Stage --shard $k/$Shards *> '$logs\$name.log'; `$LASTEXITCODE | Out-File '$logs\$name.exit'"
  Start-Process pwsh -ArgumentList '-NoProfile', '-Command', $command -WorkingDirectory $here -WindowStyle Hidden
}
"Started $Shards shards of $Script, arm $Arm ($Stage). Logs: $logs"
