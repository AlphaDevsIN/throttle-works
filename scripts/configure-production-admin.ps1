$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
Set-Location $root
Write-Host 'Production admin owner setup. Secrets stay local. No deploy or payments.'
$username=Read-Host 'Choose owner username (lowercase)'
$secret=Read-Host 'Choose a unique owner password, at least 12 characters (hidden)' -AsSecureString
$confirm=Read-Host 'Confirm password (hidden)' -AsSecureString
function Reveal($s){$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}}
try {
 $p=Reveal $secret; $c=Reveal $confirm
 if($p -cne $c){throw 'Passwords do not match'}
 $priorEncoding=$OutputEncoding
 $OutputEncoding=New-Object System.Text.UTF8Encoding($false)
 $encoded=(@{username=$username;password=$p}|ConvertTo-Json -Compress)|node "$PSScriptRoot\production-admin-account.cjs"
 if($LASTEXITCODE -ne 0 -or -not $encoded){throw 'Invalid owner account'}
 Write-Host 'Owner password hash generated. You can paste it into the named sensitive Vercel environment variable without exposing the password.'
 $encoded | Set-Clipboard
 Write-Host 'Copied owner account configuration to clipboard. Paste ONLY into TW_PROD_ADMIN_ACCOUNTS in your Vercel production environment; then clear clipboard.'
} finally{if($priorEncoding){$OutputEncoding=$priorEncoding};$p=$null;$c=$null;$encoded=$null;$secret.Dispose();$confirm.Dispose()}
