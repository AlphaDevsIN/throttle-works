$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if ((Read-Host 'Confirm this Google project is unbilled/free-tier; type YES to perform ONE fictional model request') -cne 'YES') { Write-Host 'Cancelled; no API calls made'; return }
$secure=Read-Host 'Paste Gemini API key from the unbilled test project (hidden)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
 $env:TW_GEMINI_TEST_KEY=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 node automation/test-gemini-intent.cjs --confirm-synthetic-free-tier
 if($LASTEXITCODE -ne 0){throw 'Model test did not pass; no additional requests sent'}
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose()
 Remove-Item Env:TW_GEMINI_TEST_KEY -ErrorAction SilentlyContinue
}