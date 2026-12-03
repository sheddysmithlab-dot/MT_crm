<?php
/**
 * Same-origin /api bridge: https://crm.malwatrolley.com/api/* → Docker FastAPI on VPS.
 *
 * Hostinger File Manager (PHP) and Docker often run on DIFFERENT machines —
 * use the public VPS IP in api-backend.txt (not 127.0.0.1).
 *
 * Perf: caches chosen backend for 60s so we do NOT health-probe on every request.
 */
declare(strict_types=1);

const MT_CRM_BACKEND_CACHE_TTL = 60;
const MT_CRM_BACKEND_CACHE_FILE = __DIR__ . '/.api-backend-cache.json';

function mt_crm_backends(): array
{
    $defaults = [
        'http://200.97.171.119:8015',
        'http://127.0.0.1:8015',
    ];
    $configFile = __DIR__ . '/api-backend.txt';
    $list = [];
    if (is_readable($configFile)) {
        foreach (file($configFile, FILE_IGNORE_NEW_LINES) as $line) {
            $line = trim((string) $line);
            if ($line === '' || str_starts_with($line, '#')) {
                continue;
            }
            $list[] = rtrim($line, '/');
        }
    }
    return array_values(array_unique(array_merge($list, $defaults)));
}

function mt_crm_probe_backend(string $base): bool
{
    $ch = curl_init(rtrim($base, '/') . '/api/health/live');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 2,
        CURLOPT_TIMEOUT => 4,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code >= 200 && $code < 500 && is_string($body) && str_contains($body, 'alive');
}

function mt_crm_read_backend_cache(array $backends): ?string
{
    if (!is_readable(MT_CRM_BACKEND_CACHE_FILE)) {
        return null;
    }
    $raw = @file_get_contents(MT_CRM_BACKEND_CACHE_FILE);
    if ($raw === false || $raw === '') {
        return null;
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return null;
    }
    $base = isset($data['backend']) ? (string) $data['backend'] : '';
    $ts = isset($data['ts']) ? (int) $data['ts'] : 0;
    if ($base === '' || $ts <= 0) {
        return null;
    }
    if ((time() - $ts) > MT_CRM_BACKEND_CACHE_TTL) {
        return null;
    }
    if (!in_array($base, $backends, true)) {
        return null;
    }
    return $base;
}

function mt_crm_write_backend_cache(string $backend): void
{
    $payload = json_encode([
        'backend' => $backend,
        'ts' => time(),
    ]);
    if ($payload === false) {
        return;
    }
    @file_put_contents(MT_CRM_BACKEND_CACHE_FILE, $payload, LOCK_EX);
}

function mt_crm_clear_backend_cache(): void
{
    if (is_file(MT_CRM_BACKEND_CACHE_FILE)) {
        @unlink(MT_CRM_BACKEND_CACHE_FILE);
    }
}

function mt_crm_pick_backend(array $backends, bool $forceProbe = false): ?string
{
    if (!$forceProbe) {
        $cached = mt_crm_read_backend_cache($backends);
        if ($cached !== null) {
            return $cached;
        }
    }
    foreach ($backends as $base) {
        if (mt_crm_probe_backend($base)) {
            mt_crm_write_backend_cache($base);
            return $base;
        }
    }
    // Last resort: first configured backend (may still work for proxy)
    $fallback = $backends[0] ?? null;
    if ($fallback !== null) {
        mt_crm_write_backend_cache($fallback);
    }
    return $fallback;
}

function mt_crm_proxy(string $backend, string $path): array
{
    $target = rtrim($backend, '/') . '/api';
    if ($path !== '') {
        $target .= '/' . $path;
    }
    if (!empty($_SERVER['QUERY_STRING'])) {
        parse_str($_SERVER['QUERY_STRING'], $qs);
        unset($qs['__path']);
        if ($qs) {
            $target .= '?' . http_build_query($qs);
        }
    }

    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $headers = [];
    $clientAcceptEncoding = '';
    foreach (getallheaders() ?: [] as $name => $value) {
        $lname = strtolower($name);
        if (in_array($lname, ['host', 'content-length', 'connection'], true)) {
            continue;
        }
        // Let curl negotiate compression with the backend (CURLOPT_ENCODING).
        // Do not forward raw Accept-Encoding — curl will decompress for PHP.
        if ($lname === 'accept-encoding') {
            $clientAcceptEncoding = (string) $value;
            continue;
        }
        $headers[] = $name . ': ' . $value;
    }

    $body = in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true)
        ? file_get_contents('php://input')
        : null;

    $ch = curl_init($target);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 120,
        CURLOPT_POSTFIELDS => $body,
        // Empty string = accept all encodings curl supports; auto-decompress body
        CURLOPT_ENCODING => '',
    ]);

    $raw = curl_exec($ch);
    $err = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $headerSize = (int) curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    curl_close($ch);

    return [
        'ok' => $raw !== false,
        'error' => $err,
        'status' => $status,
        'raw' => $raw,
        'headerSize' => $headerSize,
        'target' => $target,
        'clientAcceptEncoding' => $clientAcceptEncoding,
    ];
}

$path = isset($_GET['__path']) ? (string) $_GET['__path'] : '';
$path = ltrim(str_replace(['..', "\0"], '', $path), '/');

/**
 * Routes the live VPS build does not have yet.
 * Handled on this host so PDF links + approvals work without a Docker rebuild.
 */
function mt_crm_json(int $status, $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload);
    exit;
}

function mt_crm_data_dir(): string
{
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $guard = $dir . '/.htaccess';
    if (!is_file($guard)) {
        @file_put_contents($guard, "Require all denied\nDeny from all\n");
    }
    return $dir;
}

function mt_crm_require_bearer(): void
{
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if ($auth === '' && function_exists('getallheaders')) {
        foreach (getallheaders() ?: [] as $name => $value) {
            if (strtolower($name) === 'authorization') {
                $auth = (string) $value;
                break;
            }
        }
    }
    if (!preg_match('/^Bearer\s+\S{10,}/i', $auth)) {
        mt_crm_json(401, ['detail' => 'Not authenticated']);
    }
}

function mt_crm_jwt_sub(): string
{
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/Bearer\s+(\S+)/i', $auth, $m)) {
        return '';
    }
    $parts = explode('.', $m[1]);
    if (count($parts) < 2) {
        return '';
    }
    $json = base64_decode(strtr($parts[1], '-_', '+/'));
    $payload = json_decode($json ?: '', true);
    return is_array($payload) ? (string) ($payload['sub'] ?? '') : '';
}

function mt_crm_save_estimate_pdf(): void
{
    mt_crm_require_bearer();
    $raw = file_get_contents('php://input');
    $body = json_decode($raw ?: '', true);
    if (!is_array($body)) {
        mt_crm_json(400, ['detail' => 'Invalid JSON']);
    }
    $b64 = (string) ($body['base64'] ?? '');
    if (str_contains($b64, ',')) {
        $b64 = explode(',', $b64, 2)[1];
    }
    $bin = base64_decode($b64, true);
    if ($bin === false || $bin === '' || !str_starts_with($bin, '%PDF')) {
        mt_crm_json(400, ['detail' => 'File is not a PDF']);
    }
    if (strlen($bin) > 8 * 1024 * 1024) {
        mt_crm_json(413, ['detail' => 'PDF too large (max 8 MB)']);
    }
    $token = rtrim(strtr(base64_encode(random_bytes(18)), '+/', '-_'), '=');
    $dir = mt_crm_data_dir() . '/pdfs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $filename = preg_replace('/[^\w.\- +()\[\]]+/', '_', (string) ($body['filename'] ?? 'document.pdf'));
    if (!str_ends_with(strtolower($filename), '.pdf')) {
        $filename .= '.pdf';
    }
    file_put_contents($dir . '/' . $token . '.pdf', $bin, LOCK_EX);
    file_put_contents($dir . '/' . $token . '.json', json_encode([
        'filename' => substr($filename, 0, 180),
        'doc_type' => (string) ($body['doc_type'] ?? 'estimate'),
        'vehicle_no' => (string) ($body['vehicle_no'] ?? ''),
        'party_name' => (string) ($body['party_name'] ?? ''),
        'created_at' => gmdate('c'),
    ]), LOCK_EX);
    $host = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? 'crm.malwatrolley.com';
    $proto = $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'https');
    $download = $proto . '://' . $host . '/api/public/estimate-pdfs/' . $token;
    mt_crm_json(201, [
        'ok' => true,
        'id' => $token,
        'token' => $token,
        'filename' => $filename,
        'doc_type' => (string) ($body['doc_type'] ?? 'estimate'),
        'file_size' => strlen($bin),
        'download_url' => $download,
        'download_path' => '/api/public/estimate-pdfs/' . $token,
    ]);
}

function mt_crm_send_estimate_pdf(string $token): void
{
    if (!preg_match('/^[A-Za-z0-9_-]{8,80}$/', $token)) {
        mt_crm_json(404, ['detail' => 'PDF not found']);
    }
    $pdf = mt_crm_data_dir() . '/pdfs/' . $token . '.pdf';
    $metaFile = mt_crm_data_dir() . '/pdfs/' . $token . '.json';
    if (!is_file($pdf)) {
        mt_crm_json(404, ['detail' => 'PDF not found']);
    }
    $filename = 'document.pdf';
    if (is_file($metaFile)) {
        $meta = json_decode((string) file_get_contents($metaFile), true);
        if (is_array($meta) && !empty($meta['filename'])) {
            $filename = (string) $meta['filename'];
        }
    }
    http_response_code(200);
    header('Content-Type: application/pdf');
    header('Content-Disposition: inline; filename="' . str_replace('"', '', $filename) . '"');
    header('Cache-Control: private, max-age=3600');
    header('Content-Length: ' . (string) filesize($pdf));
    readfile($pdf);
    exit;
}

function mt_crm_approval_file(): string
{
    return mt_crm_data_dir() . '/approval_requests.json';
}

function mt_crm_read_approvals(): array
{
    $file = mt_crm_approval_file();
    if (!is_file($file)) {
        return [];
    }
    $rows = json_decode((string) file_get_contents($file), true);
    return is_array($rows) ? $rows : [];
}

function mt_crm_write_approvals(array $rows): void
{
    file_put_contents(mt_crm_approval_file(), json_encode(array_values($rows)), LOCK_EX);
}

function mt_crm_approvals(?string $id): void
{
    mt_crm_require_bearer();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $rows = mt_crm_read_approvals();
    if ($method === 'GET' && ($id === null || $id === '')) {
        $skip = max(0, (int) ($_GET['skip'] ?? 0));
        $limit = min(500, max(1, (int) ($_GET['limit'] ?? 100)));
        $alive = array_values(array_filter($rows, static fn ($r) => empty($r['deleted_at'])));
        usort($alive, static fn ($a, $b) => strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? '')));
        mt_crm_json(200, array_slice($alive, $skip, $limit));
    }
    if ($method === 'POST' && ($id === null || $id === '')) {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        if (!is_array($body) || empty($body['id'])) {
            mt_crm_json(400, ['detail' => 'Invalid approval']);
        }
        $rows = array_values(array_filter($rows, static fn ($r) => ($r['id'] ?? '') !== $body['id']));
        $rows[] = $body;
        mt_crm_write_approvals($rows);
        mt_crm_json(201, $body);
    }
    if ($id && $method === 'GET') {
        foreach ($rows as $row) {
            if (($row['id'] ?? '') === $id && empty($row['deleted_at'])) {
                mt_crm_json(200, $row);
            }
        }
        mt_crm_json(404, ['detail' => 'Not found']);
    }
    if ($id && in_array($method, ['PUT', 'PATCH'], true)) {
        $body = json_decode(file_get_contents('php://input') ?: '', true);
        if (!is_array($body)) {
            mt_crm_json(400, ['detail' => 'Invalid JSON']);
        }
        $found = false;
        foreach ($rows as $i => $row) {
            if (($row['id'] ?? '') === $id) {
                $rows[$i] = array_merge($row, $body, ['id' => $id]);
                $found = true;
                $body = $rows[$i];
                break;
            }
        }
        if (!$found) {
            $body['id'] = $id;
            $rows[] = $body;
        }
        mt_crm_write_approvals($rows);
        mt_crm_json(200, $body);
    }
    if ($id && $method === 'DELETE') {
        foreach ($rows as $i => $row) {
            if (($row['id'] ?? '') === $id) {
                $rows[$i]['deleted_at'] = gmdate('c');
            }
        }
        mt_crm_write_approvals($rows);
        mt_crm_json(200, ['ok' => true]);
    }
    mt_crm_json(405, ['detail' => 'Method not allowed']);
}

function mt_crm_as_list($raw): array
{
    if (is_array($raw)) {
        return array_values(array_filter(array_map('strval', $raw)));
    }
    if (is_string($raw) && $raw !== '') {
        $parsed = json_decode($raw, true);
        if (is_array($parsed)) {
            return mt_crm_as_list($parsed);
        }
    }
    return [];
}

function mt_crm_notification_feed(): void
{
    mt_crm_require_bearer();
    $userId = mt_crm_jwt_sub();
    $items = [];
    foreach (mt_crm_read_approvals() as $row) {
        if (!empty($row['deleted_at'])) {
            continue;
        }
        if (($row['status'] ?? 'pending') !== 'pending' && ($row['status'] ?? '') !== '') {
            if (($row['status'] ?? '') !== 'pending') {
                continue;
            }
        }
        $recipients = mt_crm_as_list($row['recipient_ids'] ?? []);
        if ($recipients && $userId && !in_array($userId, $recipients, true)) {
            continue;
        }
        $items[] = [
            'id' => $row['id'] ?? '',
            'kind' => 'inbox',
            'title' => $row['subject'] ?? 'Approval request',
            'subtitle' => trim(implode(' · ', array_filter([
                $row['requester_name'] ?? '',
                $row['branch_name'] ?? '',
                $row['vehicle_no'] ?? '',
            ]))),
            'created_at' => $row['created_at'] ?? null,
            'href' => '/approvals?tab=inbox',
        ];
        if (count($items) >= 25) {
            break;
        }
    }
    mt_crm_json(200, ['success' => true, 'items' => $items, 'count' => count($items), 'partial' => true]);
}

if ($path === 'estimate-pdfs' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    mt_crm_save_estimate_pdf();
}
if (preg_match('#^public/estimate-pdfs/([^/]+)$#', $path, $mtPdf) && ($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    mt_crm_send_estimate_pdf($mtPdf[1]);
}
if (preg_match('#^resources/approval_requests(?:/([^/]+))?$#', $path, $mtApr)) {
    mt_crm_approvals($mtApr[1] ?? null);
}
if ($path === 'notifications/feed' && ($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    mt_crm_notification_feed();
}

$backends = mt_crm_backends();
$backend = mt_crm_pick_backend($backends);
if ($backend === null) {
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode([
        'detail' => 'No API backend reachable. Set VPS URL in api-backend.txt',
        'tried' => $backends,
    ]);
    exit;
}

$result = mt_crm_proxy($backend, $path);

// On transport failure, clear cache and retry once with a fresh probe
if ($result['ok'] === false) {
    mt_crm_clear_backend_cache();
    $backend = mt_crm_pick_backend($backends, true);
    if ($backend === null) {
        http_response_code(502);
        header('Content-Type: application/json');
        echo json_encode([
            'detail' => 'API bridge failed: ' . ($result['error'] ?: 'unreachable'),
            'tried' => $backends,
        ]);
        exit;
    }
    $result = mt_crm_proxy($backend, $path);
}

if ($result['ok'] === false) {
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode([
        'detail' => 'API bridge failed: ' . $result['error'],
        'backend' => $backend,
        'target' => $result['target'],
    ]);
    exit;
}

$status = $result['status'];
$raw = $result['raw'];
$headerSize = $result['headerSize'];

$respHeaders = substr($raw, 0, $headerSize);
$respBody = substr($raw, $headerSize);

http_response_code($status > 0 ? $status : 502);
foreach (explode("\r\n", $respHeaders) as $line) {
    if ($line === '' || str_starts_with(strtolower($line), 'http/')) {
        continue;
    }
    $lower = strtolower($line);
    // Body is already decompressed by curl — never forward Content-Encoding
    if (str_starts_with($lower, 'transfer-encoding:')
        || str_starts_with($lower, 'content-length:')
        || str_starts_with($lower, 'connection:')
        || str_starts_with($lower, 'content-encoding:')) {
        continue;
    }
    header($line, false);
}

echo $respBody;
