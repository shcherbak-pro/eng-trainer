# Makes the synthetic speech clips of scripts/acceptance/speech-set.json (ENG-V3-02A-R2), one
# 16 kHz mono 16-bit WAV file per clip, with make-speech.ps1.
#
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/acceptance/make-speech-set.ps1 -OutDir .local/acceptance/speech-set
#
# Run it with Windows PowerShell 5.1: System.Speech is not part of PowerShell 7.
# The clips are test data, made on this computer by text-to-speech voices. They are not
# recordings of a person, and they are written to an ignored folder, never to the repository.
# A clip asks for a voice by its position among the installed English voices. With one voice
# installed, every clip uses that one.
param(
  [Parameter(Mandatory = $true)][string]$OutDir
)

Add-Type -AssemblyName System.Speech
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$set = Get-Content (Join-Path $here 'speech-set.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | ForEach-Object { $_.VoiceInfo.Name })
$synth.Dispose()
if (-not $voices) { throw 'No English text-to-speech voice is installed.' }

New-Item -ItemType Directory -Force $OutDir | Out-Null
foreach ($clip in $set.clips) {
  $voice = $voices[[Math]::Min($clip.voice, $voices.Count - 1)]
  $out = Join-Path $OutDir "$($clip.id).wav"
  & (Join-Path $here 'make-speech.ps1') -Out $out -Text $clip.text -Voice $voice -Rate $clip.rate -LeadMilliseconds $set.leadMilliseconds | Out-Null
  "$($clip.id): $voice, rate $($clip.rate), $((Get-Item $out).Length) bytes"
}
# The short words of part W (ENG-V3-02A-R2-RC1), without a silence before them.
foreach ($word in $set.words) {
  $voice = $voices[[Math]::Min($word.voice, $voices.Count - 1)]
  $out = Join-Path $OutDir "$($word.id).wav"
  & (Join-Path $here 'make-speech.ps1') -Out $out -Text $word.text -Voice $voice -Rate $word.rate -LeadMilliseconds $set.wordLeadMilliseconds | Out-Null
  "$($word.id): $voice, rate $($word.rate), $((Get-Item $out).Length) bytes"
}
