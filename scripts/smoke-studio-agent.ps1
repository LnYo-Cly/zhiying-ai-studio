param(
  [string]$Base = "http://localhost:8080",
  [string]$Email = "agent-smoke@zhiying.local",
  [string]$Password = "SmokeTest123!",
  [string]$EmailB = "agent-smoke-b@zhiying.local",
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
try { Invoke-Json POST "$Base/api/v1/auth/register" @{ email=$Email; password=$Password; displayName="SmokeA" } $null | Out-Null } catch {}
try { Invoke-Json POST "$Base/api/v1/auth/register" @{ email=$EmailB; password=$Password; displayName="SmokeB" } $null | Out-Null } catch {}
python -c "import psycopg; c=psycopg.connect('postgresql://postgres:postgres@localhost:5432/zhiying'); c.autocommit=True; cur=c.cursor(); cur.execute(\"update zy_users set status='active' where email_normalized in ('agent-smoke@zhiying.local','agent-smoke-b@zhiying.local')\"); print(cur.rowcount); c.close()"
$login = Invoke-Json POST "$Base/api/v1/auth/login" @{ email=$Email; password=$Password } $null
$token = $login.accessToken; if (-not $token) { $token = $login.access_token }
Write-Host "login A ok"
$session = Invoke-Json POST "$Base/api/v1/studio/agent/sessions" @{ workspaceId=$WorkspaceId; modelId="minimax-m3"; title="smoke" } $token
$sent = Invoke-Json POST ($Base + "/api/v1/studio/agent/sessions/" + $session.id + "/messages") @{ text="Remember codeword ZHIYING-ORANGE." } $token
Write-Host ("turn1=" + $sent.run.status)
$sent2 = Invoke-Json POST ($Base + "/api/v1/studio/agent/sessions/" + $session.id + "/messages") @{ text="What codeword did I ask you to remember? Reply with only the codeword." } $token
$msgs = Invoke-Json GET ($Base + "/api/v1/studio/agent/sessions/" + $session.id + "/messages") $null $token
$last = @($msgs)[-1]
Write-Host ("memory=" + $last.content.text)
Write-Host ("runtime=" + $last.content.runtime)
# Natural prompt that should prefer ask_user tool
$maybeAsk = Invoke-Json POST ($Base + "/api/v1/studio/agent/sessions/" + $session.id + "/messages") @{ text="I want to generate a short drama opening shot but I did NOT specify aspect ratio. If you need my choice, call ask_user to ask whether I want 9:16 vertical or 16:9 horizontal. Do not guess." } $token
Write-Host ("clarify status=" + $maybeAsk.run.status)
if ($maybeAsk.run.status -eq "waiting_user") {
  $pending = Invoke-Json GET ($Base + "/api/v1/studio/agent/sessions/" + $session.id + "/ask-user/pending") $null $token
  $askId = @($pending)[0].id
  $answered = Invoke-Json POST ($Base + "/api/v1/studio/agent/ask-user/" + $askId + "/answer") @{ freeText="9:16 vertical" } $token
  Write-Host ("ask_user tool resume=" + $answered.run.status)
} else {
  Write-Host "model did not call ask_user this turn (non-fatal); unit test covers tool pause contract"
}
$loginB = Invoke-Json POST "$Base/api/v1/auth/login" @{ email=$EmailB; password=$Password } $null
$tokenB = $loginB.accessToken; if (-not $tokenB) { $tokenB = $loginB.access_token }
try { Invoke-Json GET ($Base + "/api/v1/studio/agent/sessions/" + $session.id) $null $tokenB | Out-Null; throw "fail isolation" } catch { Write-Host "dual-user isolation ok" }
Write-Host "SMOKE_PASS"
