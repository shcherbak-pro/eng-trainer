param([Parameter(Mandatory=$true)][string]$OutDir)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$plan = Get-Content (Join-Path $PSScriptRoot 'corpus-plan.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$records = @()
try {
  $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First $plan.maximumVoices)
  if (-not $voices) { throw 'No local English SAPI voice available.' }
  New-Item -ItemType Directory -Force $OutDir | Out-Null
  foreach ($v in 0..($voices.Count - 1)) {
    $voice = $voices[$v].VoiceInfo
    $synth.SelectVoice($voice.Name)
    foreach ($rate in $plan.rates) {
      $synth.Rate = $rate
      foreach ($word in $plan.words) {
        $id = "$($word.id)-v$v-r$rate"
        $file = Join-Path $OutDir "$id.wav"
        if (Test-Path -LiteralPath $file) { throw "Refusing to overwrite $file" }
        $synth.SetOutputToWaveFile($file, $format)
        $synth.Speak([string]$word.text)
        $synth.SetOutputToNull()
        $records += @{ id=$id; wordId=$word.id; file="$id.wav"; voice=$voice.Name; culture=$voice.Culture.Name; rate=$rate; text=$word.text; variants=$word.variants; source='local Windows SAPI synthetic'; labelKind='intended-engineering-reference'; split='engineering-evaluation' }
      }
    }
  }
  $out = Join-Path $OutDir 'sapi-manifest.json'
  if (Test-Path -LiteralPath $out) { throw "Refusing to overwrite $out" }
  $records | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $out -Encoding UTF8
  Write-Output "$($records.Count) synthetic clips; $($voices.Count) voices. No microphone used."
} finally { $synth.Dispose() }
