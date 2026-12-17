[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

try {
    $printerItems = @(Get-CimInstance -ClassName Win32_Printer -ErrorAction Stop)
    try {
        $configurationItems = @(Get-CimInstance -ClassName Win32_PrinterConfiguration -ErrorAction Stop)
    }
    catch {
        $configurationItems = @()
    }

    $configurationsByName = @{}
    foreach ($configuration in $configurationItems) {
        $configurationName = [string]$configuration.Name
        if ([string]::IsNullOrWhiteSpace($configurationName)) {
            $configurationName = [string]$configuration.DeviceName
        }
        if (-not [string]::IsNullOrWhiteSpace($configurationName)) {
            $configurationsByName[$configurationName.ToLowerInvariant()] = $configuration
        }
    }

    $defaultPrinter = ''
    $defaultItem = $printerItems | Where-Object { $_.Default } | Select-Object -First 1
    if ($null -ne $defaultItem) {
        $defaultPrinter = [string]$defaultItem.Name
    }

    $printers = @(
        foreach ($printer in $printerItems) {
            $printerName = [string]$printer.Name
            $configuration = $null
            $key = $printerName.ToLowerInvariant()
            if ($configurationsByName.ContainsKey($key)) {
                $configuration = $configurationsByName[$key]
            }

            $formName = ''
            $paperWidth = 0
            if ($null -ne $configuration) {
                $formName = [string]$configuration.FormName
                if ($null -ne $configuration.PaperWidth) {
                    $paperWidth = [int]$configuration.PaperWidth
                }
            }
            $supportedPaper = @($printer.PrinterPaperNames) -join ', '
            $paperDescription = ([string]$formName + ' ' + [string]$supportedPaper).Trim()

            [pscustomobject]@{
                name                 = $printerName
                driverName           = [string]$printer.DriverName
                portName             = [string]$printer.PortName
                paperName            = $paperDescription
                paperWidthTenthsMm   = $paperWidth
                isDefault            = [bool]$printer.Default
                isOffline            = [bool]$printer.WorkOffline
                status               = [string]$printer.Status
            }
        }
    )

    $payload = [pscustomobject]@{
        printers       = $printers
        defaultPrinter = $defaultPrinter
    }
    [Console]::Out.Write((ConvertTo-Json -InputObject $payload -Depth 5 -Compress))
}
catch {
    $payload = [pscustomobject]@{
        printers       = @()
        defaultPrinter = ''
        error          = $_.Exception.Message
    }
    [Console]::Out.Write((ConvertTo-Json -InputObject $payload -Depth 3 -Compress))
    exit 1
}
