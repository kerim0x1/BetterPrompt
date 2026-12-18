# Used only by the optional personal build. Never pass the key as a CLI argument.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$directory = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\.local'))
[void][System.IO.Directory]::CreateDirectory($directory)
$destination = Join-Path $directory 'deepgram.dpapi'
$secret = Read-Host -Prompt 'Deepgram API key' -AsSecureString
$ptr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes([System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim())
    if ($bytes.Length -lt 16 -or $bytes.Length -gt 256 -or ($bytes | Where-Object { $_ -lt 33 -or $_ -gt 126 })) {
        throw 'Invalid key format.'
    }
    $protected = [System.Security.Cryptography.ProtectedData]::Protect(
        $bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser
    )
    [System.IO.File]::WriteAllBytes($destination, $protected)
    Write-Output 'Personal credential protected.'
} finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
    if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
}
