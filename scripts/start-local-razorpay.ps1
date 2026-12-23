$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Read-Private([string]$Label){
 $secure=Read-Host $Label -AsSecureString
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
}
try {
 $env:MONGODB_URI=Read-Private 'Paste THROTTLE WORKS STAGING MongoDB URI (hidden)'
 if(!$env:MONGODB_URI.StartsWith('mongodb+srv://')) {throw 'Staging Atlas URI required'}
 node scripts/staging-db-probe.cjs
 if($LASTEXITCODE -ne 0){throw 'Staging database probe failed; payment credentials not requested.'}
 $env:RAZORPAY_TEST_KEY_ID=(Read-Private 'Paste Razorpay TEST Key ID (hidden)').Trim()
 if($env:RAZORPAY_TEST_KEY_ID -notmatch '^rzp_test_[A-Za-z0-9]+$'){throw 'Only rzp_test_ credentials accepted'}
 $env:RAZORPAY_TEST_KEY_SECRET=Read-Private 'Paste Razorpay TEST Key Secret (hidden)'
 $env:TW_RAZORPAY_MODE='test'
 $env:VERCEL_ENV='preview'
 node scripts/staging-razorpay-preview.cjs --confirm-local-sandbox
} finally {
 Remove-Item Env:MONGODB_URI,Env:RAZORPAY_TEST_KEY_ID,Env:RAZORPAY_TEST_KEY_SECRET,Env:TW_RAZORPAY_MODE,Env:VERCEL_ENV -ErrorAction SilentlyContinue
}
