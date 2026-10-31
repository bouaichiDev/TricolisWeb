<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <title>Étiquette {{ $barcode }}</title>
    <style>
        @page { margin: 0; }
        body { margin: 0; font-family: DejaVu Sans, sans-serif; color: #000; }
        .label { position: relative; width: 100mm; height: 150mm; }
        .customer { position: absolute; top: 6mm; left: 8mm; right: 8mm; font-size: 18pt; font-weight: bold; }
        .line { position: absolute; left: 8mm; right: 8mm; font-size: 11pt; }
        .barcode { position: absolute; top: 34mm; left: 8mm; width: 84mm; height: 26mm; }
        .bar { position: absolute; top: 0; height: 26mm; background: #000; }
        .code { position: absolute; top: 62mm; left: 8mm; right: 8mm; text-align: center; font-size: 12pt; letter-spacing: 1pt; }
        .location { position: absolute; top: 88mm; left: 8mm; right: 8mm; font-size: 22pt; font-weight: bold; }
    </style>
</head>
<body>
<div class="label">
    <div class="customer">{{ $customer }}</div>
    <div class="line" style="top: 16mm;">{{ $order }}</div>
    <div class="line" style="top: 22mm;">{{ $reception }}</div>
    <div class="barcode">
        @foreach ($bars as $bar)
            <div class="bar" style="left: {{ $bar['left'] }}mm; width: {{ $bar['width'] }}mm;"></div>
        @endforeach
    </div>
    <div class="code">{{ $barcode }}</div>
    <div class="line" style="top: 72mm;">{{ $reference }}</div>
    <div class="location">{{ $location }}</div>
</div>
</body>
</html>
