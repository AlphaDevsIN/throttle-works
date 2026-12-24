$ErrorActionPreference = 'Stop'
$secret = Read-Host 'Paste the exact webhook secret used in Vercel and Razorpay (hidden)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $value=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  if ($value.Length -lt 16) { throw 'Incorrect webhook secret length' }
  $payload='{"event":"throttleworks.signature_probe"}'
  $bytes=[Text.Encoding]::UTF8.GetBytes($payload)
  $h=New-Object System.Security.Cryptography.HMACSHA256
  try {
    $h.Key=[Text.Encoding]::UTF8.GetBytes($value)
    $sig=([BitConverter]::ToString($h.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()
    $res=Invoke-RestMethod -Uri 'https://throttlearts.com/api/production-payments?route=webhook' -Method Post -ContentType 'application/json' -Headers @{'X-Razorpay-Signature'=$sig} -Body $bytes -TimeoutSec 25
    if($res.ok -eq $true -and $res.outcome -eq 'ignored'){Write-Host 'LIVE_WEBHOOK_SIGNATURE_PASS; NO PAYMENT EVENT OR CHARGE'}else{Write-Host 'LIVE_WEBHOOK_SIGNATURE_FAILED unexpected response'}
  } catch {
    $status=0
    if ($_.Exception.Response) {$status=[int]$_.Exception.Response.StatusCode}
    Write-Host ('LIVE_WEBHOOK_SIGNATURE_FAILED HTTP '+$status+'; check exact saved secret and endpoint')
  } finally {$h.Dispose()}
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secret.Dispose(); $value=$null; $sig=$null
}
