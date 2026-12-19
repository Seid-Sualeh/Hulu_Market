param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("register", "check")]
    [string] $Action,

    [string] $WebhookBaseUrl
)

$ErrorActionPreference = "Stop"

$token = $env:TELEGRAM_BOT_TOKEN
if ([string]::IsNullOrWhiteSpace($token)) {
    throw "Set TELEGRAM_BOT_TOKEN in this PowerShell session before running this script."
}

$apiBase = "https://api.telegram.org/bot$token"

try {
    if ($Action -eq "register") {
        if ([string]::IsNullOrWhiteSpace($WebhookBaseUrl)) {
            throw "Supply -WebhookBaseUrl, for example https://your-bot.vercel.app."
        }

        $baseUri = [Uri]$WebhookBaseUrl
        if ($baseUri.Scheme -ne "https" -or $baseUri.AbsolutePath -ne "/") {
            throw "WebhookBaseUrl must be an HTTPS origin without a path."
        }

        $secret = $env:TELEGRAM_WEBHOOK_SECRET
        if ([string]::IsNullOrWhiteSpace($secret) -or $secret -notmatch '^[A-Za-z0-9_-]{1,256}$') {
            throw "Set TELEGRAM_WEBHOOK_SECRET (1-256 letters, numbers, underscores or hyphens)."
        }

        $webhookUrl = $WebhookBaseUrl.TrimEnd("/") + "/api/telegram-webhook"
        $payload = @{
            url = $webhookUrl
            secret_token = $secret
            allowed_updates = @("message", "callback_query")
            drop_pending_updates = $false
        } | ConvertTo-Json -Depth 4 -Compress

        $result = Invoke-RestMethod -Uri "$apiBase/setWebhook" -Method Post `
            -ContentType "application/json" -Body $payload
        if (-not $result.ok) {
            throw "Telegram did not accept the webhook registration."
        }
        Write-Output "Webhook registration succeeded. URL: $webhookUrl"
    }
    else {
        $result = Invoke-RestMethod -Uri "$apiBase/getWebhookInfo" -Method Get
        if (-not $result.ok) {
            throw "Telegram could not return webhook status."
        }
        $info = $result.result
        [PSCustomObject]@{
            Url = $info.url
            PendingUpdateCount = $info.pending_update_count
            LastErrorDate = $info.last_error_date
            LastErrorMessage = $info.last_error_message
            HasCustomCertificate = $info.has_custom_certificate
        } | Format-List
    }
}
catch {
    throw "Webhook administration failed. Check the Vercel environment and Telegram configuration; credentials were not displayed."
}
