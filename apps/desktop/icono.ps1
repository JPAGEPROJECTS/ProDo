# Genera el .ico del exe a partir del icono de la web (tamaños pequeños en BMP, 256 en PNG)
param([string]$Origen, [string]$Destino)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$original = [System.Drawing.Image]::FromFile($Origen)
$entradas = @()
foreach ($lado in 16, 20, 24, 32, 40, 48, 64, 256) {
    $bmp = New-Object System.Drawing.Bitmap($lado, $lado, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $atributos = New-Object System.Drawing.Imaging.ImageAttributes
    $atributos.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
    $rect = New-Object System.Drawing.Rectangle(0, 0, $lado, $lado)
    $g.DrawImage($original, $rect, 0, 0, $original.Width, $original.Height, [System.Drawing.GraphicsUnit]::Pixel, $atributos)
    $g.Dispose()

    $ms = New-Object System.IO.MemoryStream
    if ($lado -eq 256) {
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    } else {
        $w = New-Object System.IO.BinaryWriter($ms)
        $w.Write([int]40); $w.Write([int]$lado); $w.Write([int]($lado * 2))
        $w.Write([int16]1); $w.Write([int16]32)
        foreach ($i in 1..6) { $w.Write([int]0) }
        for ($y = $lado - 1; $y -ge 0; $y--) {
            for ($x = 0; $x -lt $lado; $x++) { $w.Write([int]$bmp.GetPixel($x, $y).ToArgb()) }
        }
        # Máscara AND vacía: la transparencia va en el canal alfa
        $w.Write((New-Object byte[] ([int]([math]::Floor(($lado + 31) / 32) * 4 * $lado))))
        $w.Flush()
    }
    $entradas += , @($lado, $ms.ToArray())
    $bmp.Dispose()
}
$original.Dispose()

$salida = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter($salida)
$w.Write([int16]0); $w.Write([int16]1); $w.Write([int16]$entradas.Count)
$desplazamiento = 6 + 16 * $entradas.Count
foreach ($e in $entradas) {
    $w.Write([byte]($e[0] % 256)); $w.Write([byte]($e[0] % 256)); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([int16]1); $w.Write([int16]32)
    $w.Write([int]$e[1].Length); $w.Write([int]$desplazamiento)
    $desplazamiento += $e[1].Length
}
foreach ($e in $entradas) { $w.Write([byte[]]$e[1]) }
$w.Flush()
[System.IO.File]::WriteAllBytes($Destino, $salida.ToArray())
