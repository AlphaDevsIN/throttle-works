$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$secure=Read-Host 'Paste THROTTLE WORKS STAGING MongoDB URI (hidden)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
 $env:MONGODB_URI=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 node scripts/staging-order-status-smoke.cjs --confirm-private-staging
 if($LASTEXITCODE -ne 0){throw 'Private staging order status smoke failed'}
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secure.Dispose()
 Remove-Item Env:MONGODB_URI -ErrorAction SilentlyContinue
}