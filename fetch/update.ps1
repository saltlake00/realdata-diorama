# 자료를 새로 받아 data/ 변경분만 커밋하고 푸시한다. 작업 스케줄러용.
#   powershell -NoProfile -ExecutionPolicy Bypass -File fetch\update.ps1
# 실패하면 종료 코드 1. 로그는 fetch\update.log 에 덧붙인다(커밋 안 함).
$ErrorActionPreference = "Stop"
$repo = Split-Path $PSScriptRoot
$log = Join-Path $PSScriptRoot "update.log"
Set-Location $repo
function Write-Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" | Out-File -FilePath $log -Append -Encoding utf8 }
try {
  & python -X utf8 fetch/fetch.py 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
  if ($LASTEXITCODE -ne 0) { throw "fetch.py 실패 ($LASTEXITCODE)" }
  git pull --ff-only -q origin main
  git add -- data/airport.json data/weather.json
  git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) { Write-Log "바뀐 자료 없음"; exit 0 }
  git commit -q -m "data: 실데이터 갱신 $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  git push -q origin main
  if ($LASTEXITCODE -ne 0) { throw "push 실패" }
  Write-Log "갱신 푸시 완료"
} catch {
  Write-Log "오류: $_"; exit 1
}
