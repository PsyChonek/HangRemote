#Requires -Version 5.1
# Renders a 1024x1024 HangRemote app icon to $OutPath.
param(
    [string]$OutPath = "$PSScriptRoot\icon-source.png"
)

Add-Type -AssemblyName System.Drawing

$size = 1024
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded-rect background path
function New-RoundedRectPath {
    param($rect, [float]$radius)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $radius * 2
    $path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
    $path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
    $path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
    $path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

$pad = 40
$bgRect = New-Object System.Drawing.Rectangle $pad, $pad, ($size - 2 * $pad), ($size - 2 * $pad)
$bgPath = New-RoundedRectPath $bgRect 200

# Gradient fill: deep indigo (top-left) to violet (bottom-right)
$c1 = [System.Drawing.Color]::FromArgb(255, 49, 46, 129)    # indigo-900
$c2 = [System.Drawing.Color]::FromArgb(255, 124, 58, 237)   # violet-600
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($bgRect, $c1, $c2, 135.0)
$g.FillPath($grad, $bgPath)

# Subtle top highlight for depth
$highlightRect = New-Object System.Drawing.Rectangle $pad, $pad, ($size - 2 * $pad), (($size - 2 * $pad) / 2)
$hc1 = [System.Drawing.Color]::FromArgb(45, 255, 255, 255)
$hc2 = [System.Drawing.Color]::FromArgb(0, 255, 255, 255)
$hgrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($highlightRect, $hc1, $hc2, 90.0)
$g.SetClip($bgPath)
$g.FillRectangle($hgrad, $highlightRect)
$g.ResetClip()

# Circular arc around the monogram -- "recurring / remote" hint
$center = New-Object System.Drawing.PointF (($size / 2), ($size / 2))
$arcRadius = 340
$arcRect = New-Object System.Drawing.RectangleF `
    ($center.X - $arcRadius), ($center.Y - $arcRadius), `
    ($arcRadius * 2), ($arcRadius * 2)

$arcColor = [System.Drawing.Color]::FromArgb(220, 165, 243, 252)   # cyan-200 ish
$arcPen = New-Object System.Drawing.Pen $arcColor, 42
$arcPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$arcPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
# Draw ~290deg arc starting at -55deg, leaving a gap for the arrowhead
$g.DrawArc($arcPen, $arcRect, -55, 290)

# Arrowhead at the end of the arc (tangent to arc)
$arrowAngleDeg = -55 + 290  # end angle in degrees (GDI)
$arrowAngleRad = ($arrowAngleDeg * [math]::PI) / 180.0
$endX = $center.X + $arcRadius * [math]::Cos($arrowAngleRad)
$endY = $center.Y + $arcRadius * [math]::Sin($arrowAngleRad)

# Tangent direction (perpendicular to radius, clockwise along arc)
$tx = -[math]::Sin($arrowAngleRad)
$ty = [math]::Cos($arrowAngleRad)
# Outward radial direction
$rx = [math]::Cos($arrowAngleRad)
$ry = [math]::Sin($arrowAngleRad)

$ah = 70   # arrowhead half-size
$tipX = $endX + $tx * $ah
$tipY = $endY + $ty * $ah
$baseAX = $endX + $rx * $ah * 0.9
$baseAY = $endY + $ry * $ah * 0.9
$baseBX = $endX - $rx * $ah * 0.9
$baseBY = $endY - $ry * $ah * 0.9

$arrowPts = @(
    (New-Object System.Drawing.PointF $tipX, $tipY),
    (New-Object System.Drawing.PointF $baseAX, $baseAY),
    (New-Object System.Drawing.PointF $baseBX, $baseBY)
)
$arrowBrush = New-Object System.Drawing.SolidBrush $arcColor
$g.FillPolygon($arrowBrush, $arrowPts)

# "H" monogram, bold, centered
$fontFamily = New-Object System.Drawing.FontFamily "Segoe UI"
$font = New-Object System.Drawing.Font $fontFamily, 520, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)

$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center

$textRect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
$g.DrawString("H", $font, $textBrush, $textRect, $sf)

# Save
$resolved = [System.IO.Path]::GetFullPath($OutPath)
$dir = [System.IO.Path]::GetDirectoryName($resolved)
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$bmp.Save($resolved, [System.Drawing.Imaging.ImageFormat]::Png)

$g.Dispose()
$bmp.Dispose()
Write-Host "Wrote $resolved"
