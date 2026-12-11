$ErrorActionPreference = 'Stop'
$settings = @{}
Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\.env.production.local') | ForEach-Object {
    if ($_ -match '^([A-Z_]+)="(.*)"$') { $settings[$matches[1]] = $matches[2] }
}
$origin = 'https://site-omega-lac-23.vercel.app'
$dbHeaders = @{apikey=$settings.SUPABASE_SERVICE_ROLE_KEY;Authorization=('Bearer ' + $settings.SUPABASE_SERVICE_ROLE_KEY)}
function Request-Json($uri, $method='GET', $body=$null, $headers=@{}) {
    $argsForRequest = @{Uri=$uri;Method=$method;Headers=$headers;TimeoutSec=30;ContentType='application/json; charset=utf-8'}
    if ($null -ne $body) { $argsForRequest.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 20 -Compress)) }
    Invoke-RestMethod @argsForRequest
}
function Database($path, $method='GET', $body=$null) {
    Request-Json ($settings.SUPABASE_URL + '/rest/v1/' + $path) $method $body ($dbHeaders + @{Prefer='return=representation'})
}
$config = Request-Json ($origin+'/api/config')
if (!$config.reportsEnabled) { throw 'Reports are not enabled' }
$group = 'ТЕСТТЕКСТА-' + [Guid]::NewGuid().ToString().Substring(0,8).ToUpper().Replace('A','А').Replace('B','В').Replace('C','С').Replace('E','Е')
$students = @(
 @{id=[Guid]::NewGuid().ToString();token=[Guid]::NewGuid().ToString();name='Проверка — свободный ответ';answers=@(0,1,0,0,"Я стал внимательнее к истории города.`nХочу беречь его памятники.");score=4},
 @{id=[Guid]::NewGuid().ToString();token=[Guid]::NewGuid().ToString();name='Проверка — одна ошибка';answers=@(0,0,0,0,'Я хочу больше узнать об истории Великого Новгорода.');score=3}
)
$hashAlgorithm = [Security.Cryptography.SHA256]::Create()
$tokenHash = [BitConverter]::ToString($hashAlgorithm.ComputeHash([Text.Encoding]::UTF8.GetBytes($students[0].token))).Replace('-','').ToLower()
$hashAlgorithm.Dispose()
$batch = Database 'rpc/quiz_start' 'POST' @{p_id=$students[0].id;p_token_hash=$tokenHash;p_name=$students[0].name;p_class=$group}
if (([DateTimeOffset]::Parse($batch.due_at)-[DateTimeOffset]::Parse($batch.started_at)).TotalSeconds -ne 600) { throw 'Incorrect normal time window' }
Database ('quiz_batches?id=eq.'+$batch.id) 'PATCH' @{due_at=[DateTimeOffset]::UtcNow.AddSeconds(35).ToString('o')} | Out-Null
foreach ($student in $students) {
    $started = Request-Json ($origin+'/api/start') 'POST' @{id=$student.id;token=$student.token;name=$student.name;group=$group}
    if ($started.batchId -ne $batch.id) { throw 'Class batch mismatch' }
    $finished = Request-Json ($origin+'/api/finish') 'POST' @{id=$student.id;token=$student.token;answers=$student.answers}
    if ($finished.score -ne $student.score) { throw 'Score mismatch' }
}
Write-Output 'Public API accepted free text; server scores are 4/4 and 3/4.'
for ($attemptNumber=0; $attemptNumber -lt 24; $attemptNumber++) {
    Start-Sleep -Seconds 5
    $rows = @(Database ('quiz_batches?id=eq.'+$batch.id+'&select=id,sent_at,snapshot'))
    $stored = $rows[0]
    if ($stored.sent_at) {
        foreach ($student in $students) {
            $saved = @($stored.snapshot.attempts | Where-Object id -eq $student.id)[0]
            if ($saved.answers[4] -cne $student.answers[4]) { throw 'Free text was altered in report snapshot' }
        }
        Write-Output 'Free text including newlines preserved in the report; Gmail confirmed acceptance.'
        foreach ($student in $students) { Database ('quiz_attempts?id=eq.'+$student.id) 'DELETE' | Out-Null }
        Database ('quiz_batches?id=eq.'+$batch.id) 'DELETE' | Out-Null
        Write-Output 'Synthetic records removed.'
        exit 0
    }
}
Write-Output ('Report not confirmed; synthetic batch retained: '+$batch.id)
exit 1
