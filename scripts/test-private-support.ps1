$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$secret=Read-Host 'Paste THROTTLE WORKS STAGING MongoDB URI (hidden)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
 $env:MONGODB_URI=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 node scripts/staging-support-smoke.cjs --confirm-private-staging
 if($LASTEXITCODE -ne 0){throw 'Private staging support smoke failed'}
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secret.Dispose()
 Remove-Item Env:MONGODB_URI -ErrorAction SilentlyContinue
}
