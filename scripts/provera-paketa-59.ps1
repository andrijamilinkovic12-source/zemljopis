# PowerShell 7. Čita samo javne resurse i Capacitor konfiguraciju. Ne raspakuje na disk.
[CmdletBinding()]
param([switch]$ZahtevajAktuelnoIzdanje)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$web = Join-Path $root 'www'
$app = Join-Path $root 'android/app'
$cfg = Get-Content -Raw -LiteralPath (Join-Path $root 'capacitor.config.json') | ConvertFrom-Json
$hashes = [System.Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
foreach ($file in Get-ChildItem -LiteralPath $web -File -Recurse -Force) {
    $name = [IO.Path]::GetRelativePath($web, $file.FullName).Replace('\','/')
    $hashes[$name] = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
}
$releasePage = Join-Path $app ('src/release/assets/public/' + $cfg.server.errorPath)
$pageHash = (Get-FileHash -LiteralPath $releasePage -Algorithm SHA256).Hash
function ConvertTo-CanonicalConfig($item) {
    if ($item -is [pscustomobject]) {
        $keys = [ordered]@{}
        foreach ($k in ($item.PSObject.Properties.Name | Sort-Object -CaseSensitive)) {
            $keys[$k] = ConvertTo-CanonicalConfig $item.$k
        }
        return $keys
    }
    return $item
}
function Read-PackageHash($entry) {
    $s = $entry.Open()
    try { return (Get-FileHash -InputStream $s -Algorithm SHA256).Hash }
    finally { $s.Dispose() }
}
function Read-PackageConfig($entry) {
    if (!$entry -or $entry.Length -gt 65536) { return $null }
    $s = [IO.StreamReader]::new($entry.Open())
    try { return ($s.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop) }
    catch { return $null }
    finally { $s.Dispose() }
}
$gradle = Get-Content -Raw -LiteralPath (Join-Path $app 'build.gradle')
$version = [regex]::Match($gradle, 'versionName\s+"([0-9.]+)"').Groups[1].Value
$code = [regex]::Match($gradle, 'versionCode\s+(\d+)').Groups[1].Value
$candidate = "Zemljopis-$version-$code.aab"
$current = $false
$found = 0
foreach ($dir in 'release','build/outputs/apk','build/outputs/bundle') {
    $folder = Join-Path $app $dir
    if (!(Test-Path -LiteralPath $folder)) { continue }
    foreach ($f in Get-ChildItem -LiteralPath $folder -File -Recurse) {
        if ($f.Extension -notin '.apk','.aab' -or $f.Name -match 'androidTest') { continue }
        $found++
        $label = if ($f.Name -match '^(Zemljopis-[0-9.]+-\d+(-UNSIGNED)?|app-(qaLocal|debug|release)|previous-signed)\.(aab|apk)$') { $f.Name } else { "Paket $found" }
        $variant = if ($f.BaseName -match 'qaLocal') { 'qaLocal' } elseif ($f.BaseName -match 'debug') { 'debug' } else { 'release' }
        $prefix = if ($f.Extension -eq '.aab') { 'base/assets/' } else { 'assets/' }
        $zip = [IO.Compression.ZipFile]::OpenRead($f.FullName)
        try {
            $missing = 0
            $changed = 0
            $extra = 0
            foreach ($name in $hashes.Keys) {
                $entry = $zip.GetEntry($prefix + 'public/' + $name)
                if (!$entry) { $missing++ }
                elseif ((Read-PackageHash $entry) -ne $hashes[$name]) { $changed++ }
            }
            foreach ($entry in $zip.Entries) {
                if (!$entry.FullName.StartsWith($prefix + 'public/') -or !$entry.Name) { continue }
                $name = $entry.FullName.Substring($prefix.Length + 7)
                if (!$hashes.ContainsKey($name) -and $name -cnotin 'cordova.js','cordova_plugins.js',$cfg.server.errorPath) { $extra++ }
            }
            $c = Read-PackageConfig $zip.GetEntry($prefix + 'capacitor.config.json')
            $expected = if ($variant -eq 'release') { $cfg } else {
                Get-Content -Raw -LiteralPath (Join-Path $app "src/$variant/assets/capacitor.config.json") | ConvertFrom-Json
            }
            $same = $c -and (((ConvertTo-CanonicalConfig $c) | ConvertTo-Json -Depth 20 -Compress) -ceq ((ConvertTo-CanonicalConfig $expected) | ConvertTo-Json -Depth 20 -Compress))
            $page = $zip.GetEntry($prefix + 'public/' + $cfg.server.errorPath)
            $pageOk = if ($variant -eq 'release') { $page -and ((Read-PackageHash $page) -eq $pageHash) } else { !$page }
            $ok = $same -and $pageOk -and ($missing + $changed + $extra -eq 0)
            if ($dir -eq 'release' -and $f.Name -ceq $candidate -and $ok) { $current = $true }
            [pscustomobject]@{ Paket=$label; Nedostaje=$missing; Razlicito=$changed; Visak=$extra; Konfiguracija=$same; Ekran=$pageOk; Uskladjeno=$ok }
        } finally { $zip.Dispose() }
    }
}
if (!$found) { Write-Warning 'Nema lokalnih paketa za poređenje.' }
if ($ZahtevajAktuelnoIzdanje -and !$current) { throw 'Nema usklađenog kandidata za izdanje. Potpis i nativni sadržaj zahtevaju zasebnu proveru.' }
