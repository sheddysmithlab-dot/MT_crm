<?php
/** Quick diag: which backend is reachable from Hostinger PHP */
declare(strict_types=1);
header('Content-Type: application/json');
$candidates = [];
$file = __DIR__ . '/api-backend.txt';
if (is_readable($file)) {
    foreach (file($file, FILE_IGNORE_NEW_LINES) as $line) {
        $line = trim((string) $line);
        if ($line !== '' && !str_starts_with($line, '#')) {
            $candidates[] = rtrim($line, '/');
        }
    }
}
$candidates[] = 'http://200.97.171.119:8015';
$out = [];
foreach (array_unique($candidates) as $base) {
    $url = $base . '/api/health/live';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 5,
    ]);
    $body = curl_exec($ch);
    $out[] = [
        'backend' => $base,
        'http' => (int) curl_getinfo($ch, CURLINFO_HTTP_CODE),
        'error' => curl_error($ch) ?: null,
        'body' => is_string($body) ? substr($body, 0, 200) : null,
    ];
    curl_close($ch);
}
echo json_encode(['ok' => true, 'checks' => $out], JSON_PRETTY_PRINT);
