[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$PrinterName,

    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$DataPath,

    [Parameter(Mandatory = $false)]
    [string]$DocumentName = 'Ticket ABCell',

    [Parameter(Mandatory = $true)]
    [ValidateRange(1, 2147483647)]
    [long]$ExpectedBytes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

namespace ABCell.NativePrinting
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DocInfo1
    {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string DocumentName;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string OutputFile;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string DataType;
    }

    public static class WinSpool
    {
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool OpenPrinter(
            string printerName,
            out IntPtr printerHandle,
            IntPtr defaults);

        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern int StartDocPrinter(
            IntPtr printerHandle,
            int level,
            ref DocInfo1 documentInfo);

        [DllImport("winspool.drv", SetLastError = true)]
        public static extern bool StartPagePrinter(IntPtr printerHandle);

        [DllImport("winspool.drv", SetLastError = true)]
        public static extern bool WritePrinter(
            IntPtr printerHandle,
            IntPtr bytes,
            int count,
            out int written);

        [DllImport("winspool.drv", SetLastError = true)]
        public static extern bool EndPagePrinter(IntPtr printerHandle);

        [DllImport("winspool.drv", SetLastError = true)]
        public static extern bool EndDocPrinter(IntPtr printerHandle);

        [DllImport("winspool.drv", SetLastError = true)]
        public static extern bool ClosePrinter(IntPtr printerHandle);
    }
}
'@

function Get-Win32ErrorMessage {
    param([string]$Operation)
    $nativeError = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    $detail = New-Object System.ComponentModel.Win32Exception($nativeError)
    return "$Operation falló (error $nativeError): $($detail.Message)"
}

$printerHandle = [IntPtr]::Zero
$nativeBuffer = [IntPtr]::Zero
$documentStarted = $false
$pageStarted = $false
$bytesWritten = 0
$jobId = 0
$failure = ''

try {
    if (-not [IO.File]::Exists($DataPath)) {
        throw "No existe el archivo RAW temporal: $DataPath"
    }
    $bytes = [IO.File]::ReadAllBytes($DataPath)
    if ($bytes.LongLength -ne $ExpectedBytes) {
        throw "El archivo temporal contiene $($bytes.LongLength) bytes; se esperaban $ExpectedBytes."
    }
    if ($bytes.Length -le 0) {
        throw 'El trabajo RAW está vacío.'
    }

    $nativeBuffer = [Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
    [Runtime.InteropServices.Marshal]::Copy($bytes, 0, $nativeBuffer, $bytes.Length)

    $opened = [ABCell.NativePrinting.WinSpool]::OpenPrinter(
        $PrinterName,
        [ref]$printerHandle,
        [IntPtr]::Zero)
    if (-not $opened) {
        throw (Get-Win32ErrorMessage 'OpenPrinter')
    }

    $documentInfo = New-Object ABCell.NativePrinting.DocInfo1
    $documentInfo.DocumentName = $DocumentName
    $documentInfo.OutputFile = $null
    $documentInfo.DataType = 'RAW'
    $jobId = [ABCell.NativePrinting.WinSpool]::StartDocPrinter(
        $printerHandle,
        1,
        [ref]$documentInfo)
    if ($jobId -le 0) {
        throw (Get-Win32ErrorMessage 'StartDocPrinter')
    }
    $documentStarted = $true

    if (-not [ABCell.NativePrinting.WinSpool]::StartPagePrinter($printerHandle)) {
        throw (Get-Win32ErrorMessage 'StartPagePrinter')
    }
    $pageStarted = $true

    while ($bytesWritten -lt $bytes.Length) {
        $remaining = $bytes.Length - $bytesWritten
        $writtenInCall = 0
        $pointer = [IntPtr]::Add($nativeBuffer, $bytesWritten)
        $writeOk = [ABCell.NativePrinting.WinSpool]::WritePrinter(
            $printerHandle,
            $pointer,
            $remaining,
            [ref]$writtenInCall)

        if ($writtenInCall -gt 0) {
            if ($writtenInCall -gt $remaining) {
                throw "WritePrinter informó más bytes ($writtenInCall) que los solicitados ($remaining)."
            }
            $bytesWritten += $writtenInCall
        }
        if (-not $writeOk) {
            throw (Get-Win32ErrorMessage 'WritePrinter')
        }
        if ($writtenInCall -le 0) {
            throw 'WritePrinter no avanzó; se canceló para evitar un bucle infinito.'
        }
    }

    if ($bytesWritten -ne $ExpectedBytes) {
        throw "Escritura incompleta: $bytesWritten de $ExpectedBytes bytes."
    }
}
catch {
    $failure = $_.Exception.Message
}
finally {
    if ($pageStarted -and $printerHandle -ne [IntPtr]::Zero) {
        try {
            if (-not [ABCell.NativePrinting.WinSpool]::EndPagePrinter($printerHandle) -and -not $failure) {
                $failure = Get-Win32ErrorMessage 'EndPagePrinter'
            }
        }
        catch {
            if (-not $failure) { $failure = $_.Exception.Message }
        }
    }
    if ($documentStarted -and $printerHandle -ne [IntPtr]::Zero) {
        try {
            if (-not [ABCell.NativePrinting.WinSpool]::EndDocPrinter($printerHandle) -and -not $failure) {
                $failure = Get-Win32ErrorMessage 'EndDocPrinter'
            }
        }
        catch {
            if (-not $failure) { $failure = $_.Exception.Message }
        }
    }
    if ($printerHandle -ne [IntPtr]::Zero) {
        try {
            [void][ABCell.NativePrinting.WinSpool]::ClosePrinter($printerHandle)
        }
        catch {
            if (-not $failure) { $failure = $_.Exception.Message }
        }
    }
    if ($nativeBuffer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::FreeHGlobal($nativeBuffer)
    }
}

if ($failure) {
    $payload = [pscustomobject]@{
        ok           = $false
        status       = 'error'
        printerName  = $PrinterName
        jobId        = $jobId
        bytesWritten = $bytesWritten
        expectedBytes = $ExpectedBytes
        error        = $failure
    }
    [Console]::Out.Write((ConvertTo-Json -InputObject $payload -Compress))
    exit 1
}

$payload = [pscustomobject]@{
    ok            = $true
    status        = 'sent'
    printerName   = $PrinterName
    jobId         = $jobId
    bytesWritten  = $bytesWritten
    expectedBytes = $ExpectedBytes
}
[Console]::Out.Write((ConvertTo-Json -InputObject $payload -Compress))
