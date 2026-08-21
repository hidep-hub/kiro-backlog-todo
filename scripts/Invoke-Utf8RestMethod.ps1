# Invoke-Utf8RestMethod.ps1
#
# Purpose:
#   Windows PowerShell 5.1's Invoke-RestMethod converts the request body string
#   using the system ANSI codepage (932/Shift_JIS on Japanese Windows) at send time.
#   This corrupts multi-byte characters (e.g. Japanese) in JSON bodies into "?" (0x3F),
#   which can end up written into the backlog markdown files via the dashboard API
#   (for example "???" stored as a status value).
#
#   This helper explicitly encodes the body as UTF-8 bytes before sending,
#   which avoids the corruption.
#
# Install:
#   setup.ps1 copies this file to "$env:USERPROFILE\.kiro\config\Invoke-Utf8RestMethod.ps1".
#
# Usage:
#   . "$env:USERPROFILE\.kiro\config\Invoke-Utf8RestMethod.ps1"   # dot-source
#   Invoke-Utf8RestMethod -Uri "http://localhost:3333/api/add-task" `
#     -Method POST `
#     -Body @{ title = "your title here"; project = "my-project" }
#
# Notes:
#   - Works on both PowerShell 5.1 and 7 (uses only standard .NET APIs).
#   - Body accepts a hashtable, PSCustomObject, or an already-serialized JSON string.
#   - The dashboard server also validates status values against a known whitelist
#     and rejects unknown ones with HTTP 400. This helper is a defense-in-depth
#     measure, not a replacement for that check.
#   - Do NOT add non-ASCII (e.g. Japanese) literals to this file. A BOM-less .ps1 file
#     containing multi-byte characters can be misread by Windows PowerShell 5.1 under
#     the system ANSI codepage, corrupting the script and causing parse errors.
function Invoke-Utf8RestMethod {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]
        [string]$Uri,
        [Parameter(Mandatory = $true)]
        [ValidateSet('GET', 'POST', 'PUT', 'PATCH', 'DELETE')]
        [string]$Method,
        [Parameter(Mandatory = $false)]
        $Body,
        [Parameter(Mandatory = $false)]
        [string]$ContentType = 'application/json; charset=utf-8'
    )
    $utf8 = New-Object System.Text.UTF8Encoding($false)  # no BOM
    if ($null -eq $Body) {
        return Invoke-RestMethod -Uri $Uri -Method $Method
    }
    # If Body is already a JSON string, use it as-is. Otherwise serialize it.
    $jsonString = if ($Body -is [string]) {
        $Body
    } else {
        $Body | ConvertTo-Json -Compress -Depth 6
    }
    $bodyBytes = $utf8.GetBytes($jsonString)
    Invoke-RestMethod -Uri $Uri -Method $Method -ContentType $ContentType -Body $bodyBytes
}
