<?php
/**
 * Website → CRM lead intake (Hostinger MySQL).
 * POST JSON → inserts crm_customers row type=lead, source=website.
 *
 * Config: lead-api-config.php (gitignored) next to this file.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'detail' => 'POST only']);
    exit;
}

$configFile = __DIR__ . '/lead-api-config.php';
if (!is_readable($configFile)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'detail' => 'lead-api-config.php missing']);
    exit;
}

/** @var array{host:string,user:string,pass:string,name:string,port?:int} $cfg */
$cfg = require $configFile;

$raw = file_get_contents('php://input');
$data = json_decode($raw ?: '[]', true);
if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'detail' => 'Invalid JSON']);
    exit;
}

// Honeypot
if (!empty($data['website'])) {
    echo json_encode(['ok' => true, 'id' => null]);
    exit;
}

$phone = preg_replace('/[^\d+]/', '', (string) ($data['phone'] ?? ''));
if (strlen(preg_replace('/\D/', '', $phone)) < 10) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'detail' => 'Valid phone number is required']);
    exit;
}

$name = trim((string) ($data['name'] ?? ''));
if ($name === '') {
    $digits = preg_replace('/\D/', '', $phone);
    $name = 'Website lead (' . substr($digits, -10) . ')';
}

$city = trim((string) ($data['city'] ?? ''));
$email = trim((string) ($data['email'] ?? ''));
$vehicle = trim((string) ($data['vehicle'] ?? ''));
$reg = trim((string) ($data['reg'] ?? ''));
$towing = trim((string) ($data['towing'] ?? ''));
$datetime = trim((string) ($data['datetime'] ?? ''));
$notesExtra = trim((string) ($data['notes'] ?? ''));
$damage = $data['damage'] ?? [];
if (!is_array($damage)) {
    $damage = [];
}

$noteLines = ['[Website Estimate Request]'];
if ($damage) {
    $noteLines[] = 'Work: ' . implode(', ', array_map('strval', $damage));
}
if ($towing !== '') {
    $noteLines[] = 'Towing: ' . $towing;
}
if ($datetime !== '') {
    $noteLines[] = 'Preferred: ' . $datetime;
}
if ($vehicle !== '') {
    $noteLines[] = 'Vehicle: ' . $vehicle;
}
if ($reg !== '') {
    $noteLines[] = 'Reg: ' . $reg;
}
if ($notesExtra !== '') {
    $noteLines[] = 'Notes: ' . $notesExtra;
}
$notes = implode("\n", $noteLines);

$vehicles = [];
if ($reg !== '') {
    $vehicles[] = $reg;
} elseif ($vehicle !== '') {
    $vehicles[] = $vehicle;
}
$vehiclesJson = $vehicles ? json_encode(array_values($vehicles), JSON_UNESCAPED_UNICODE) : '';


$id = sprintf(
    '%04x%04x-%04x-%04x-%04x-%04x%04x%04x',
    random_int(0, 0xffff),
    random_int(0, 0xffff),
    random_int(0, 0xffff),
    random_int(0, 0x0fff) | 0x4000,
    random_int(0, 0x3fff) | 0x8000,
    random_int(0, 0xffff),
    random_int(0, 0xffff),
    random_int(0, 0xffff)
);
$now = gmdate('Y-m-d H:i:s');

mysqli_report(MYSQLI_REPORT_OFF);
$port = (int) ($cfg['port'] ?? 3306);
$mysqli = @new mysqli($cfg['host'], $cfg['user'], $cfg['pass'], $cfg['name'], $port);
if ($mysqli->connect_errno) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'detail' => 'DB connection failed']);
    exit;
}
$mysqli->set_charset('utf8mb4');

// Ensure source column exists (ignore errors)
@$mysqli->query("ALTER TABLE crm_customers ADD COLUMN source VARCHAR(64) NULL DEFAULT NULL");

$sql = 'INSERT INTO crm_customers
  (id, name, phone, email, type, status, city, vehicles, notes, source, created_at, updated_at, synced_from)
  VALUES (?, ?, ?, ?, \'lead\', \'hot\', ?, ?, ?, \'website\', ?, ?, \'website\')';
$stmt = $mysqli->prepare($sql);
if (!$stmt) {
    // Fallback without source column
    $sql2 = 'INSERT INTO crm_customers
      (id, name, phone, email, type, status, city, vehicles, notes, created_at, updated_at, synced_from)
      VALUES (?, ?, ?, ?, \'lead\', \'hot\', ?, ?, ?, ?, ?, \'website\')';
    $notes = $notes . "\nSource: website";
    $stmt = $mysqli->prepare($sql2);
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'detail' => 'Prepare failed: ' . $mysqli->error]);
        $mysqli->close();
        exit;
    }
    $stmt->bind_param('sssssssss', $id, $name, $phone, $email, $city, $vehiclesJson, $notes, $now, $now);
} else {
    $stmt->bind_param('sssssssss', $id, $name, $phone, $email, $city, $vehiclesJson, $notes, $now, $now);
}

if (!$stmt->execute()) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'detail' => 'Insert failed: ' . $stmt->error]);
    $stmt->close();
    $mysqli->close();
    exit;
}

$stmt->close();
$mysqli->close();

http_response_code(201);
echo json_encode(['ok' => true, 'id' => $id, 'type' => 'lead', 'status' => 'hot', 'source' => 'website']);
