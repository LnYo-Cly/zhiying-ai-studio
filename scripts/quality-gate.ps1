[CmdletBinding()]
param(
    [switch]$SkipHarness
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function Invoke-GateStep {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][string]$Command,
        [Parameter(Mandatory = $false)][string[]]$Arguments = @(),
        [Parameter(Mandatory = $false)][string]$WorkingDirectory = $root
    )

    Write-Host "== $Label =="
    Push-Location $WorkingDirectory
    try {
        & $Command @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "$Label failed with exit code $LASTEXITCODE."
        }
    } finally {
        Pop-Location
    }
}

Invoke-GateStep -Label "Whitespace" -Command "git" -Arguments @("diff", "--check")
Invoke-GateStep -Label "Governance" -Command "node" -Arguments @("scripts/validate-governance.mjs")

Invoke-GateStep -Label "Frontend lint" -Command "npm" -Arguments @("run", "lint") -WorkingDirectory (Join-Path $root "web")
Invoke-GateStep -Label "Frontend typecheck" -Command "npm" -Arguments @("run", "typecheck") -WorkingDirectory (Join-Path $root "web")
Invoke-GateStep -Label "Frontend tests" -Command "npm" -Arguments @("run", "test") -WorkingDirectory (Join-Path $root "web")
Invoke-GateStep -Label "Frontend build" -Command "npm" -Arguments @("run", "build") -WorkingDirectory (Join-Path $root "web")
Invoke-GateStep -Label "Backend tests" -Command "mvn" -Arguments @("-B", "-ntp", "test", "-f", "backend/pom.xml")

if (-not $SkipHarness) {
    if (-not (Get-Command ha -ErrorAction SilentlyContinue)) {
        throw "Harness CLI 'ha' is required locally. Use -SkipHarness only in environments without the CLI."
    }
    Invoke-GateStep -Label "Harness check" -Command "ha" -Arguments @("check", "--json")
}

Write-Host "Quality gate passed."
