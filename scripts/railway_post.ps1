# Raw Railway GraphQL POST. Invoked by scripts/railway_gql.py — sends the
# request with Windows PowerShell (the only client this network's egress lets
# through to Railway's Cloudflare) and echoes the body as base64 so encoding
# never gets mangled by the console codepage.
#
# Reads $env:RQ_BODY (JSON payload) and $env:RAILWAY_TOKEN. No secrets here.

$headers = @{ Authorization = "Bearer $env:RAILWAY_TOKEN" }
# Send the payload as raw bytes: PS 5.1's string -Body path re-interprets the
# \" escapes inside the JSON and corrupts the query.
$bytes = [System.Text.Encoding]::UTF8.GetBytes($env:RQ_BODY)
$wr = Invoke-WebRequest -Uri "https://backboard.railway.com/graphql/v2" -Method Post `
    -Headers $headers -Body $bytes -ContentType 'application/json' `
    -UseBasicParsing -TimeoutSec 60
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$wr.Content))
Write-Output $b64
