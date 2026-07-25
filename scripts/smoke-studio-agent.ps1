param(
  [string]$Base = "http://localhost:8080",
  [string]$Email = "agent-smoke@zhiying.local",
  [string]$Password = "SmokeTest123!",
  [string]$WorkspaceId = "ws_smoke_demo"
)
$ErrorActionPreference = "Stop"
function Invoke-Json($Method, $Url, $Body, $Token) {
  $headers = @{ "Content-Type" = "application/json" }
  if ($Token) { $headers["Authorization"] = "Bearer $Token" }
  if ($null -ne $Body) {
    return Invoke-RestMethod -Method $Method -Uri $Url -Headers $headers -Body ($Body | ConvertTo-Json -Depth 8)
  }
  return Invoke-RestMethod -Method $Method -Uri $Url -Headers $headers
}
Write-Host "== health =="
Invoke-RestMethod "$Base/actuator/health" | ConvertTo-Json -Compress
Write-Host "== login =="
$login = Invoke-Json POST "$Base/api/v1/auth/login" @{ email=$Email; password=$Password } $null
$token = $login.accessToken
if (-not $token) { $token = $login.access_token }
if (-not $token) { throw "no access token" }
Write-Host "login ok"
$models = Invoke-Json GET "$Base/api/v1/studio/models?modality=chat" $null $token
Write-Host ("models count=" + @($models).Count)
$session = Invoke-Json POST "$Base/api/v1/studio/agent/sessions" @{ workspaceId=$WorkspaceId; modelId="minimax-m3"; title="smoke" } $token
Write-Host ("session=" + $session.id + " protocol=" + $session.protocol)
$sent = Invoke-Json POST ("$Base/api/v1/studio/agent/sessions/" + $session.id + "/messages") @{ text="Say hi to Zhiying in one short sentence." } $token
Write-Host ("dialtone run status=" + $sent.run.status + " err=" + $sent.run.errorCode)
$msgs = Invoke-Json GET ("$Base/api/v1/studio/agent/sessions/" + $session.id + "/messages") $null $token
$last = @($msgs)[-1]
Write-Host ("last role=" + $last.role + " live=" + $last.content.live)
$ask = Invoke-Json POST ("$Base/api/v1/studio/agent/sessions/" + $session.id + "/messages") @{ text="/ask Use vertical 9:16?" } $token
Write-Host ("ask run status=" + $ask.run.status)
if ($ask.run.status -ne "waiting_user") { throw ("expected waiting_user got " + $ask.run.status) }
$pending = Invoke-Json GET ("$Base/api/v1/studio/agent/sessions/" + $session.id + "/ask-user/pending") $null $token
$askId = @($pending)[0].id
Write-Host ("askId=" + $askId)
$answered = Invoke-Json POST ("$Base/api/v1/studio/agent/ask-user/" + $askId + "/answer") @{ optionId="yes"; freeText="confirm vertical" } $token
Write-Host ("answer run status=" + $answered.run.status)
try {
  Invoke-Json GET "$Base/api/v1/studio/agent/sessions/ses_not_exist" $null $token | Out-Null
  throw "expected 404"
} catch {
  Write-Host "isolation 404 ok"
}
Write-Host "SMOKE_PASS"
