param([switch]$AuthOnly,[switch]$Enroll)
$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSEdition -eq "Desktop") {
    $env:PSModulePath = "$PSHOME\Modules;" + $env:PSModulePath
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1"
}
$folder = Join-Path $env:LOCALAPPDATA 'DelliveryRescue'
$file = Join-Path $folder 'voice.dpapi'
try {
    if ($Enroll -or (Test-Path -LiteralPath $file)) {
        if ($Enroll) {
            $raw = [Console]::In.ReadToEnd()
            $secret = ConvertTo-SecureString -String $raw -AsPlainText -Force
        } else {
            $secret = ConvertTo-SecureString -String (Get-Content -LiteralPath $file -Raw).Trim()
            $raw = [System.Net.NetworkCredential]::new("", $secret).Password
        }
        $settings = ConvertFrom-Json -InputObject $raw
        $env:TWILIO_ACCOUNT_SID = $settings.sid
        $env:TWILIO_AUTH_TOKEN = $settings.token
        $env:TWILIO_FROM = $settings.caller
        $env:VOICE_TEST_TO = $settings.recipient
        if ($Enroll) {
            node "$PSScriptRoot/voice-check.js" --auth-only
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            [void][System.IO.Directory]::CreateDirectory($folder)
            [System.IO.File]::WriteAllText($file, (ConvertFrom-SecureString -SecureString $secret))
            exit 0
        }
        if ($AuthOnly) { node "$PSScriptRoot/voice-check.js" --auth-only }
        else { node "$PSScriptRoot/voice-check.js" }
        exit $LASTEXITCODE
    }
    Write-Host "No saved voice settings. These entries apply only to this session."
    $env:TWILIO_ACCOUNT_SID = (Read-Host "Twilio Account SID").Trim()
    $secret = Read-Host "Twilio Auth Token (hidden)" -AsSecureString
    $env:TWILIO_AUTH_TOKEN = [System.Net.NetworkCredential]::new("", $secret).Password.Trim()
    node "$PSScriptRoot/voice-check.js" --auth-only
    if ($LASTEXITCODE -ne 0 -or $AuthOnly) { exit $LASTEXITCODE }
    $env:TWILIO_FROM = (Read-Host "Twilio voice number including + and country code").Trim()
    $env:VOICE_TEST_TO = (Read-Host "Your own verified phone including + and country code").Trim()
    node "$PSScriptRoot/voice-check.js"
    $result = $LASTEXITCODE
} finally {
    $env:TWILIO_AUTH_TOKEN = $null
    if ($secret) { $secret.Dispose() }
}
exit $result
