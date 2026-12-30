param([switch]$Nova)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
$salt = [Convert]::FromBase64String([Console]::ReadLine())
if ($salt.Length -ne 32) { exit 2 }
$w = [Windows.Window]::new()
$w.Title = 'Zemljopis — oporavak'
$w.Width = 500
$w.SizeToContent = 'Height'
$w.WindowStartupLocation = 'CenterScreen'
$w.ResizeMode = 'NoResize'
$w.Topmost = $true
$panel = [Windows.Controls.StackPanel]::new()
$panel.Margin = 24
$w.Content = $panel
function DodajTekst([string]$tekst) {
    $t = [Windows.Controls.TextBlock]::new()
    $t.Text = $tekst
    $t.TextWrapping = 'Wrap'
    $t.Margin = '0,8,0,6'
    $t.FontSize = 15
    [void]$panel.Children.Add($t)
}
function DodajPolje {
    $p = [Windows.Controls.PasswordBox]::new()
    $p.FontSize = 18
    $p.Padding = 5
    [void]$panel.Children.Add($p)
    return $p
}
if ($Nova) {
    DodajTekst 'Nova lozinka za kopiju baze (najmanje 16 znakova). Izaberi jedinstvenu dugu lozinku i sačuvaj je van računara. Ovo nije lozinka za MongoDB.'
} else { DodajTekst 'Unesi lozinku za oporavak kopije baze Zemljopis.' }
$a = DodajPolje
if ($Nova) { DodajTekst 'Ponovi novu lozinku'; $b = DodajPolje }
$poruka = [Windows.Controls.TextBlock]::new()
$poruka.Foreground = 'DarkRed'
$poruka.Margin = '0,10,0,10'
[void]$panel.Children.Add($poruka)
$ok = [Windows.Controls.Button]::new()
$ok.Content = 'Potvrdi'
$ok.Height = 36
$ok.IsDefault = $true
$ok.Add_Click({
    if ($a.Password.Trim().Length -lt 16) { $poruka.Text = 'Potrebno je najmanje 16 znakova.'; return }
    if ($Nova -and ![string]::Equals($a.Password,$b.Password,[StringComparison]::Ordinal)) {
        $poruka.Text = 'Lozinke se razlikuju. Ponovi unos.'; return
    }
    $w.DialogResult = $true
})
[void]$panel.Children.Add($ok)
$w.Add_ContentRendered({[void]$a.Focus()})
if ($w.ShowDialog() -ne $true) { exit 3 }
$bytes = [Text.Encoding]::UTF8.GetBytes($a.Password)
$a.Clear()
if ($Nova) { $b.Clear() }
try {
    $key = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($bytes,$salt,1000000,[Security.Cryptography.HashAlgorithmName]::SHA256,32)
    [Console]::Write([Convert]::ToBase64String($key))
} finally {
    [Array]::Clear($bytes,0,$bytes.Length)
    if ($key) { [Array]::Clear($key,0,$key.Length) }
}
