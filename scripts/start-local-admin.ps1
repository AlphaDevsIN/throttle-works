param([switch]$Verify, [switch]$AdminVerifyOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Read-Private([string]$Label) {
 $secure = Read-Host $Label -AsSecureString
 $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
}
try {
 $env:MONGODB_URI = Read-Private 'Paste THROTTLE WORKS STAGING MongoDB URI (hidden)'
 if (!$env:MONGODB_URI.StartsWith('mongodb+srv://')) { throw 'Staging Atlas URI required' }
 node scripts/staging-db-probe.cjs
 if ($LASTEXITCODE -ne 0) { throw 'Staging database unavailable' }
 if ($Verify -or $AdminVerifyOnly) {
  if ($Verify) {
   node scripts/staging-checkout-smoke.cjs --confirm-staging-checkout
   if ($LASTEXITCODE -ne 0) { throw 'Staging reservation smoke failed' }
  }
  node scripts/staging-admin-product-smoke.cjs --confirm-staging-admin
  if ($LASTEXITCODE -ne 0) { throw 'Staging admin product smoke failed' }
  node scripts/staging-admin-order-smoke.cjs --confirm-staging-admin
  if ($LASTEXITCODE -ne 0) { throw 'Staging admin order smoke failed' }
  if ($AdminVerifyOnly) { Write-Host 'STAGING_ADMIN_SMOKES_PASS' } else { Write-Host 'STAGING_RESERVATION_AND_ADMIN_SMOKES_PASS' }
 }
 $env:TW_LOCAL_OWNER_USERNAME = (Read-Host 'Choose private staging owner username (lowercase, 3-32 characters)').Trim()
 if ($env:TW_LOCAL_OWNER_USERNAME -cnotmatch '^[a-z][a-z0-9._-]{2,31}$') { throw 'Invalid owner username' }
 $env:TW_LOCAL_OWNER_PASSWORD = Read-Private 'Choose staging-only owner password (12+ characters, hidden)'
 if ($env:TW_LOCAL_OWNER_PASSWORD.Length -lt 12) { throw 'Password too short' }
 $env:TW_LOCAL_STAFF_USERNAME = (Read-Host 'Optional staging staff username (blank to skip)').Trim()
 if ($env:TW_LOCAL_STAFF_USERNAME) {
  if ($env:TW_LOCAL_STAFF_USERNAME -cnotmatch '^[a-z][a-z0-9._-]{2,31}$' -or $env:TW_LOCAL_STAFF_USERNAME -ceq $env:TW_LOCAL_OWNER_USERNAME) { throw 'Choose a different valid staff username' }
  $env:TW_LOCAL_STAFF_PASSWORD = Read-Private 'Choose separate staging-only staff password (12+ characters, hidden)'
  if ($env:TW_LOCAL_STAFF_PASSWORD.Length -lt 12) { throw 'Password too short' }
 }
 $accounts = node scripts/staging-admin-accounts.cjs --configure-local-staging
 if ($LASTEXITCODE -ne 0 -or !$accounts) { throw 'Could not configure staging accounts' }
 Remove-Item Env:TW_LOCAL_OWNER_PASSWORD,Env:TW_LOCAL_STAFF_PASSWORD -ErrorAction SilentlyContinue
 $env:TW_STAGING_ADMIN_ACCOUNTS = $accounts
 $accounts = $null
 $env:VERCEL_ENV = 'preview'
 node scripts/staging-shop-preview.cjs --confirm-local-staging
 if ($LASTEXITCODE -ne 0) { throw 'Local admin runner did not start' }
} finally {
 Remove-Item Env:MONGODB_URI,Env:TW_LOCAL_OWNER_USERNAME,Env:TW_LOCAL_OWNER_PASSWORD,Env:TW_LOCAL_STAFF_USERNAME,Env:TW_LOCAL_STAFF_PASSWORD,Env:TW_STAGING_ADMIN_ACCOUNTS,Env:VERCEL_ENV -ErrorAction SilentlyContinue
}
