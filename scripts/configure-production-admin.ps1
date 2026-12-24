$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
Set-Location $root
Write-Host 'Production admin owner reset. Secrets stay local. No deploy or payments.'
do {
 $username=(Read-Host 'Owner username (press Enter for tw-owner)').Trim().ToLowerInvariant()
 if([string]::IsNullOrWhiteSpace($username)){$username='tw-owner'}
 $validUser=$username -cmatch '^[a-z][a-z0-9._-]{2,31}$'
 if(!$validUser){Write-Host 'Username must be 3-32 characters: lowercase letters, digits, dot, underscore or hyphen; start with a letter.' -ForegroundColor Yellow}
} until($validUser)
function Reveal($s){$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}}
$priorEncoding=$OutputEncoding
try{
 $OutputEncoding=New-Object System.Text.UTF8Encoding($false)
 do{
  $secret=$null;$confirm=$null;$p=$null;$c=$null;$valid=$false
  try{
   $secret=Read-Host 'Choose unique password (12 to 128 characters, hidden)' -AsSecureString
   $p=Reveal $secret
   if($p.Length -lt 12 -or $p.Length -gt 128 -or [Text.Encoding]::UTF8.GetByteCount($p) -gt 512){
    Write-Host 'Password must have at least 12 and at most 128 characters. Try again.' -ForegroundColor Yellow
    continue
   }
   if($p -match '^\s|\s$'){
    Write-Host 'Do not start or end the password with a space. Try again.' -ForegroundColor Yellow
    continue
   }
   $confirm=Read-Host 'Confirm password (hidden)' -AsSecureString
   $c=Reveal $confirm
   if($p -cne $c){Write-Host 'Passwords do not match. Try again.' -ForegroundColor Yellow;continue}
   $valid=$true
   $encoded=(@{username=$username;password=$p}|ConvertTo-Json -Compress)|node "$PSScriptRoot\production-admin-account.cjs"
   if($LASTEXITCODE -ne 0 -or -not $encoded){throw 'Owner generation failed after local input validation. No account copied.'}
   $encoded | Set-Clipboard
   Write-Host "Owner configuration generated for username: $username"
   Write-Host 'Copied to clipboard. Paste ONLY into TW_PROD_ADMIN_ACCOUNTS in your Vercel production environment; then clear clipboard.'
  } finally{
   $p=$null;$c=$null;$encoded=$null
   if($secret){$secret.Dispose()};if($confirm){$confirm.Dispose()}
  }
 } until($valid)
}finally{$OutputEncoding=$priorEncoding}
