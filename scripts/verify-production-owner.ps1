$ErrorActionPreference='Stop'
$base='https://throttlearts.com/api/production-admin?route='
$origin=@{'Origin'='https://throttlearts.com'}
$username=(Read-Host 'Owner username (Enter for tw-owner)').Trim().ToLowerInvariant()
if(!$username){$username='tw-owner'}
$secret=Read-Host 'Enter your current owner password (hidden)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try{
 $password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 $json=@{username=$username;password=$password}|ConvertTo-Json -Compress
 $payload=[Text.Encoding]::UTF8.GetBytes($json)
 $session=$null
 try{
  $result=Invoke-RestMethod -Uri ($base+'login') -Method Post -ContentType 'application/json; charset=utf-8' -Headers $origin -Body $payload -SessionVariable session -TimeoutSec 30
 }catch{
  $code=$_.Exception.Response.StatusCode.value__
  if($code -eq 401){Write-Host 'OWNER_CHECK_INVALID_CREDENTIALS: the server rejected this username/password.'}
  elseif($code -eq 429){Write-Host 'OWNER_CHECK_RATE_LIMITED: wait at least 60 seconds before another attempt.'}
  elseif($code -eq 503){Write-Host 'OWNER_CHECK_SERVER_UNAVAILABLE: configuration or database problem.'}
  else{Write-Host "OWNER_CHECK_REQUEST_FAILED: HTTP $code"}
  return
 }
 if(!$result.ok -or !$result.csrf){Write-Host 'OWNER_CHECK_UNEXPECTED_RESPONSE';return}
 try{
  $dashboard=Invoke-RestMethod -Uri ($base+'dashboard') -Method Get -WebSession $session -TimeoutSec 30
  if($dashboard.ok -and $dashboard.account.role -eq 'owner'){Write-Host ('OWNER_CHECK_PASS; USERNAME=' + $dashboard.account.username + '; DRAFT_PRODUCTS=' + $dashboard.summary.draftProducts)}
  else{Write-Host 'OWNER_CHECK_LOGIN_OK_DASHBOARD_UNVERIFIED'}
 }catch{Write-Host 'OWNER_CHECK_LOGIN_OK_DASHBOARD_REQUEST_FAILED'}
 finally{
  try{
   $null=Invoke-RestMethod -Uri ($base+'logout') -Method Post -ContentType 'application/json' -Headers @{'Origin'='https://throttlearts.com';'X-CSRF-Token'=$result.csrf} -Body '{}' -WebSession $session -TimeoutSec 10
  }catch{}
 }
}finally{
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secret.Dispose()
 $password=$null;$json=$null;$payload=$null;$result=$null;$dashboard=$null;$session=$null
}
