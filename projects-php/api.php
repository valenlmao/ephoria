<?php
/**
 * ephoria / projects — Zero-dependency PHP 7.4+ / 8.x Backend for Shared Web Hosting
 * Mirrors projects/server.js API routes, auth/sessions, profiles, and Catbox.moe + local uploads.
 */

if (!function_exists('str_contains')) {
    function str_contains(string $haystack, string $needle): bool {
        return $needle === '' || strpos($haystack, $needle) !== false;
    }
}
if (!function_exists('str_starts_with')) {
    function str_starts_with(string $haystack, string $needle): bool {
        return $needle === '' || strncmp($haystack, $needle, strlen($needle)) === 0;
    }
}
if (!function_exists('str_ends_with')) {
    function str_ends_with(string $haystack, string $needle): bool {
        return $needle === '' || ($haystack !== '' && substr($haystack, -strlen($needle)) === $needle);
    }
}

set_exception_handler(function (Throwable $e): void {
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode(['error' => 'Server error: ' . $e->getMessage()], JSON_UNESCAPED_SLASHES);
    exit;
});

register_shutdown_function(function (): void {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode(['error' => 'PHP fatal error: ' . $err['message']], JSON_UNESCAPED_SLASHES);
    }
});

const SESSION_COOKIE = 'ephoria_session';
const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const HANDLE_RE = '/^[a-zA-Z0-9._-]{3,24}$/';
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const IMAGE_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const AUDIO_EXTENSIONS = ['.mp3'];
const AUDIO_MIMES = ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'audio/x-mp3', 'application/octet-stream'];
const VALID_VISIBILITY = ['public', 'unlisted', 'private'];

$ROOT = __DIR__;
$DATA_DIR = $ROOT . '/data';
$UPLOADS_DIR = $ROOT . '/uploads';

if (!is_dir($DATA_DIR) && !@mkdir($DATA_DIR, 0755, true)) {
    throw new RuntimeException('Cannot create data/ directory. Set folder permissions to 0755.');
}
if (!is_dir($UPLOADS_DIR) && !@mkdir($UPLOADS_DIR, 0755, true)) {
    throw new RuntimeException('Cannot create uploads/ directory. Set folder permissions to 0755.');
}
if (!file_exists($DATA_DIR . '/.htaccess')) {
    @file_put_contents($DATA_DIR . '/.htaccess', "Require all denied\nDeny from all\n");
}

function json_out(int $status, array $payload): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function write_json_atomic(string $filePath, array $data): void {
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) throw new RuntimeException('Failed to encode JSON.');
    $tmp = $filePath . '.' . getmypid() . '.' . bin2hex(random_bytes(3)) . '.tmp';
    $ok = @file_put_contents($tmp, $json, LOCK_EX);
    if ($ok === false) $ok = @file_put_contents($tmp, $json);
    if ($ok !== false && @rename($tmp, $filePath)) return;
    @unlink($tmp);
    if (@file_put_contents($filePath, $json) === false) {
        throw new RuntimeException('Cannot write to data/ folder. Check permissions (0755).');
    }
}

const DEFAULT_CENSOR_WORDS = [
    'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'shitty',
    'bitch', 'bitches', 'asshole', 'bastard', 'cunt', 'dick', 'cock', 'pussy',
    'whore', 'slut', 'fag', 'faggot', 'nigger', 'nigga', 'retard', 'retarded', 'kys',
    'anjing', 'bangsat', 'bajingan', 'kontol', 'memek', 'jembut', 'ngentot',
    'pepek', 'lonte', 'perek', 'pelacur', 'goblok', 'goblog', 'tolol',
    'keparat', 'jancok', 'jancuk', 'kimak', 'pukimak', 'pantek', 'asu',
];

$MOD_CACHED_KEY = null;
$MOD_CACHED_PATTERN = null;

function default_moderation_data(): array {
    return [
        'reports' => [],
        'customBlockedWords' => [],
        'removedDefaultWords' => [],
        'featuredProjectIds' => [],
        'potdProjectId' => null,
        'modCode' => '',
        'auditLog' => [],
    ];
}

function normalize_moderation_data($raw): array {
    $base = default_moderation_data();
    if (!is_array($raw)) return $base;
    return [
        'reports' => is_array($raw['reports'] ?? null) ? $raw['reports'] : [],
        'customBlockedWords' => is_array($raw['customBlockedWords'] ?? null) ? $raw['customBlockedWords'] : [],
        'removedDefaultWords' => is_array($raw['removedDefaultWords'] ?? null) ? $raw['removedDefaultWords'] : [],
        'featuredProjectIds' => is_array($raw['featuredProjectIds'] ?? null) ? $raw['featuredProjectIds'] : [],
        'potdProjectId' => is_string($raw['potdProjectId'] ?? null) && $raw['potdProjectId'] !== '' ? $raw['potdProjectId'] : null,
        'modCode' => is_string($raw['modCode'] ?? null) ? $raw['modCode'] : '',
        'auditLog' => is_array($raw['auditLog'] ?? null) ? $raw['auditLog'] : [],
    ];
}

function read_moderation(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/moderation.json';
    if (!file_exists($path)) {
        $seed = default_moderation_data();
        write_json_atomic($path, $seed);
        return $seed;
    }
    $parsed = json_decode((string)file_get_contents($path), true);
    return normalize_moderation_data($parsed);
}

function write_moderation(array $data): void {
    global $DATA_DIR, $MOD_CACHED_KEY, $MOD_CACHED_PATTERN;
    $MOD_CACHED_KEY = null;
    $MOD_CACHED_PATTERN = null;
    write_json_atomic($DATA_DIR . '/moderation.json', normalize_moderation_data($data));
}

function get_effective_admin_setup_code(): string {
    global $DATA_DIR;
    $envCode = trim((string)(getenv('EPHORIA_ADMIN_CODE') ?: ''));
    if ($envCode !== '') return $envCode;
    $codePath = $DATA_DIR . '/admin_code.txt';
    if (is_file($codePath)) {
        return trim((string)file_get_contents($codePath));
    }
    $adb = read_accounts();
    $hasAdmin = false;
    foreach ($adb['accounts'] ?? [] as $a) {
        if (($a['role'] ?? 'member') === 'admin') { $hasAdmin = true; break; }
    }
    if (!$hasAdmin) {
        $code = strtoupper(bin2hex(random_bytes(8)));
        @file_put_contents($codePath, $code . "\n");
        return $code;
    }
    return '';
}

function get_active_censor_words(?array $mdb = null): array {
    $mod = $mdb ?? read_moderation();
    $removed = array_flip(array_filter(array_map(
        static fn($w) => strtolower(trim((string)$w)),
        $mod['removedDefaultWords'] ?? []
    )));
    $out = [];
    $seen = [];
    foreach (DEFAULT_CENSOR_WORDS as $w) {
        $lw = strtolower($w);
        if (isset($removed[$lw]) || isset($seen[$lw])) continue;
        $seen[$lw] = true;
        $out[] = $lw;
    }
    foreach ($mod['customBlockedWords'] ?? [] as $w) {
        $lw = strtolower(trim((string)$w));
        if (strlen($lw) < 2 || isset($seen[$lw])) continue;
        $seen[$lw] = true;
        $out[] = $lw;
    }
    return $out;
}

function censor_text(string $text): string {
    global $MOD_CACHED_KEY, $MOD_CACHED_PATTERN;
    if ($text === '') return '';
    $words = get_active_censor_words();
    $key = implode('|', $words);
    if ($MOD_CACHED_KEY !== $key) {
        $MOD_CACHED_KEY = $key;
        if (empty($words)) {
            $MOD_CACHED_PATTERN = '';
        } else {
            $escaped = array_map(static fn($w) => preg_quote($w, '/'), $words);
            $MOD_CACHED_PATTERN = '/\b(' . implode('|', $escaped) . ')(?:s|es|ed|ing|er|ers|nya|an)?\b/iu';
        }
    }
    if (!$MOD_CACHED_PATTERN) return $text;
    return preg_replace_callback($MOD_CACHED_PATTERN, static function (array $m): string {
        $w = $m[0];
        $len = function_exists('mb_strlen') ? mb_strlen($w, 'UTF-8') : strlen($w);
        if ($len <= 2) return str_repeat('*', $len);
        $first = function_exists('mb_substr') ? mb_substr($w, 0, 1, 'UTF-8') : substr($w, 0, 1);
        return $first . str_repeat('*', $len - 1);
    }, $text) ?? $text;
}

function append_audit_log(array &$mdb, string $actor, string $action, string $target = '', string $details = ''): void {
    if (!isset($mdb['auditLog']) || !is_array($mdb['auditLog'])) $mdb['auditLog'] = [];
    array_unshift($mdb['auditLog'], [
        'id' => 'au_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'actor' => $actor ?: 'system',
        'action' => $action,
        'target' => substr($target, 0, 120),
        'details' => substr($details, 0, 240),
        'createdAt' => iso_now(),
    ]);
    if (count($mdb['auditLog']) > 200) {
        $mdb['auditLog'] = array_slice($mdb['auditLog'], 0, 200);
    }
}

function get_suspended_handle_map(?array $adb = null): array {
    $data = $adb ?? read_accounts();
    $map = [];
    foreach ($data['accounts'] ?? [] as $a) {
        if (!empty($a['suspended']) && !empty($a['handle'])) {
            $map[strtolower((string)$a['handle'])] = true;
        }
    }
    return $map;
}

function sanitize_text($val, int $maxLen = 4000): string {
    if (!is_string($val)) return '';
    $trimmed = trim($val);
    $sliced = function_exists('mb_substr')
        ? mb_substr($trimmed, 0, $maxLen, 'UTF-8')
        : substr($trimmed, 0, $maxLen);
    return censor_text($sliced);
}

function sanitize_handle($raw, string $fallback = 'you'): string {
    $cleaned = preg_replace('/[^a-zA-Z0-9._-]/', '', sanitize_text($raw, 32));
    return $cleaned !== '' ? $cleaned : $fallback;
}

function is_valid_url($raw): bool {
    if (!is_string($raw) || trim($raw) === '') return false;
    $parts = parse_url(trim($raw));
    if (!$parts || empty($parts['scheme']) || empty($parts['host'])) return false;
    $scheme = strtolower($parts['scheme']);
    return $scheme === 'http' || $scheme === 'https';
}

function detect_platform(string $urlStr): string {
    $host = strtolower((string)parse_url($urlStr, PHP_URL_HOST));
    $host = preg_replace('/^www\./', '', $host);
    if (str_contains($host, 'drive.google.com')) return 'Google Drive';
    if (str_contains($host, 'dropbox.com')) return 'Dropbox';
    if (str_contains($host, 'mega.nz')) return 'MEGA';
    if (str_contains($host, 'soundcloud.com')) return 'SoundCloud';
    if (str_contains($host, 'bandcamp.com')) return 'Bandcamp';
    if (str_contains($host, 'github.com')) return 'GitHub';
    if (str_contains($host, 'gumroad.com')) return 'Gumroad';
    if (str_contains($host, 'catbox.moe')) return 'Catbox';
    return $host !== '' ? $host : 'Link';
}

function generate_peaks(string $seed = 'ephoria', int $count = 64): array {
    $peaks = [];
    $h = 2166136261;
    $len = strlen($seed);
    for ($i = 0; $i < $len; $i++) {
        $h ^= ord($seed[$i]);
        $h = ($h * 16777619) & 0xFFFFFFFF;
    }
    for ($i = 0; $i < $count; $i++) {
        $h = ($h * 1664525 + 1013904223) & 0xFFFFFFFF;
        $n = ($h & 0xFFFF) / 65535.0;
        $env = 0.35 + 0.55 * sin(($i / $count) * M_PI);
        $peaks[] = round(max(0.12, min(0.98, $env * (0.45 + 0.55 * $n))), 3);
    }
    return $peaks;
}

function iso_now(int $offsetSec = 0): string {
    return gmdate('Y-m-d\TH:i:s.000\Z', time() + $offsetSec);
}

// ============================================================================
// Seed Data (matches projects/server.js)
// ============================================================================

function get_seed_accounts(): array {
    return ['accounts' => []];
}

function get_seed_profiles(): array {
    return ['profiles' => []];
}

function get_seed_projects(): array {
    return ['projects' => []];
}

// ============================================================================
// JSON Store Helpers
// ============================================================================

function read_accounts(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/accounts.json';
    if (!file_exists($path)) {
        $seed = get_seed_accounts();
        write_json_atomic($path, $seed);
        return $seed;
    }
    $parsed = json_decode((string)file_get_contents($path), true);
    if (!is_array($parsed) || !isset($parsed['accounts']) || !is_array($parsed['accounts'])) {
        $seed = get_seed_accounts();
        write_json_atomic($path, $seed);
        return $seed;
    }
    return $parsed;
}

function write_accounts(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/accounts.json', $data);
}

function read_sessions(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/sessions.json';
    if (!file_exists($path)) return ['sessions' => []];
    $parsed = json_decode((string)file_get_contents($path), true);
    if (!is_array($parsed) || !isset($parsed['sessions']) || !is_array($parsed['sessions'])) {
        return ['sessions' => []];
    }
    return $parsed;
}

function write_sessions(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/sessions.json', $data);
}

function read_profiles(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/profiles.json';
    if (!file_exists($path)) {
        $seed = get_seed_profiles();
        write_json_atomic($path, $seed);
        return $seed;
    }
    $parsed = json_decode((string)file_get_contents($path), true);
    if (!is_array($parsed) || !isset($parsed['profiles']) || !is_array($parsed['profiles'])) {
        $seed = get_seed_profiles();
        write_json_atomic($path, $seed);
        return $seed;
    }
    return $parsed;
}

function write_profiles(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/profiles.json', $data);
}

function read_db(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/projects.json';
    if (!file_exists($path)) {
        $seed = get_seed_projects();
        write_json_atomic($path, $seed);
        return $seed;
    }
    $parsed = json_decode((string)file_get_contents($path), true);
    if (!is_array($parsed) || !isset($parsed['projects']) || !is_array($parsed['projects'])) {
        $seed = get_seed_projects();
        write_json_atomic($path, $seed);
        return $seed;
    }
    return $parsed;
}

function write_db(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/projects.json', $data);
}

// ============================================================================
// Auth & Session Helpers
// ============================================================================

function is_mod_role(?string $role): bool {
    return $role === 'admin' || $role === 'moderator';
}

function is_admin_role(?string $role): bool {
    return $role === 'admin';
}

function sanitize_account(?array $acc): ?array {
    if (!$acc) return null;
    return [
        'id' => $acc['id'],
        'handle' => $acc['handle'],
        'email' => $acc['email'],
        'role' => $acc['role'] ?? 'member',
        'suspended' => !empty($acc['suspended']),
        'suspendedReason' => !empty($acc['suspended']) ? (string)($acc['suspendedReason'] ?? '') : '',
        'createdAt' => $acc['createdAt'],
    ];
}

function is_https_request(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') return true;
    if (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') return true;
    return false;
}

function set_session_cookie(string $token): void {
    setcookie(SESSION_COOKIE, $token, [
        'expires' => time() + SESSION_TTL_SEC,
        'path' => '/',
        'secure' => is_https_request(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function clear_session_cookie(): void {
    setcookie(SESSION_COOKIE, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => is_https_request(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function parse_user_agent_label(string $ua): string {
    if ($ua === '') return 'Unknown device';
    if (preg_match('/curl|httpie|node-fetch|undici|postman/i', $ua)) return 'API client';
    $browser = 'Browser';
    if (stripos($ua, 'Edg/') !== false) $browser = 'Edge';
    elseif (stripos($ua, 'Chrome/') !== false && stripos($ua, 'Chromium') === false) $browser = 'Chrome';
    elseif (stripos($ua, 'Firefox/') !== false) $browser = 'Firefox';
    elseif (stripos($ua, 'Safari/') !== false && stripos($ua, 'Chrome/') === false) $browser = 'Safari';

    $os = '';
    if (preg_match('/iPhone|iPad/i', $ua)) $os = 'iOS';
    elseif (stripos($ua, 'Android') !== false) $os = 'Android';
    elseif (preg_match('/Mac OS X|Macintosh/i', $ua)) $os = 'macOS';
    elseif (stripos($ua, 'Windows') !== false) $os = 'Windows';
    elseif (stripos($ua, 'Linux') !== false) $os = 'Linux';

    return $os !== '' ? "$browser on $os" : $browser;
}

function get_session_id(array $sess): string {
    return $sess['id'] ?? ('se_' . substr((string)($sess['tokenHash'] ?? ''), 0, 12));
}

function create_session(array $account): void {
    $rawToken = bin2hex(random_bytes(32));
    $sdb = read_sessions();
    $now = time();
    $nowIso = iso_now();
    $sdb['sessions'] = array_values(array_filter(
        $sdb['sessions'],
        fn($s) => strtotime((string)($s['expiresAt'] ?? '')) > $now
    ));
    $sdb['sessions'][] = [
        'id' => 'se_' . base_convert((string)$now, 10, 36) . '_' . bin2hex(random_bytes(4)),
        'tokenHash' => hash('sha256', $rawToken),
        'userId' => $account['id'],
        'handle' => $account['handle'],
        'userAgent' => sanitize_text($_SERVER['HTTP_USER_AGENT'] ?? '', 240),
        'createdAt' => $nowIso,
        'lastSeenAt' => $nowIso,
        'expiresAt' => iso_now(SESSION_TTL_SEC),
    ];
    write_sessions($sdb);
    set_session_cookie($rawToken);
}

function revoke_current_session(): void {
    $rawToken = $_COOKIE[SESSION_COOKIE] ?? '';
    if ($rawToken !== '') {
        $th = hash('sha256', $rawToken);
        $sdb = read_sessions();
        $sdb['sessions'] = array_values(array_filter(
            $sdb['sessions'],
            fn($s) => ($s['tokenHash'] ?? '') !== $th
        ));
        write_sessions($sdb);
    }
    clear_session_cookie();
}

function revoke_all_user_sessions(string $userId): void {
    $sdb = read_sessions();
    $sdb['sessions'] = array_values(array_filter(
        $sdb['sessions'],
        fn($s) => ($s['userId'] ?? '') !== $userId
    ));
    write_sessions($sdb);
}

function resolve_auth(): array {
    $rawToken = $_COOKIE[SESSION_COOKIE] ?? '';
    if ($rawToken === '') return [null, null];
    $th = hash('sha256', $rawToken);
    $sdb = read_sessions();
    $now = time();
    $foundIdx = null;
    foreach ($sdb['sessions'] as $idx => $s) {
        if (($s['tokenHash'] ?? '') === $th && strtotime((string)($s['expiresAt'] ?? '')) > $now) {
            $foundIdx = $idx;
            break;
        }
    }
    if ($foundIdx === null) return [null, null];
    $sess = $sdb['sessions'][$foundIdx];
    $adb = read_accounts();
    foreach ($adb['accounts'] as $acc) {
        if ($acc['id'] === ($sess['userId'] ?? '')) {
            if (!empty($acc['suspended'])) {
                return [null, null];
            }
            $sid = get_session_id($sess);
            $lastSeen = strtotime((string)($sess['lastSeenAt'] ?? '1970-01-01'));
            if ($now - $lastSeen > 300) {
                $sdb['sessions'][$foundIdx]['lastSeenAt'] = iso_now();
                if (empty($sdb['sessions'][$foundIdx]['id'])) {
                    $sdb['sessions'][$foundIdx]['id'] = $sid;
                }
                write_sessions($sdb);
            }
            return [sanitize_account($acc), $sid];
        }
    }
    return [null, null];
}

[$AUTH_USER, $AUTH_SESSION_ID] = resolve_auth();

function require_auth(): array {
    global $AUTH_USER;
    if (!$AUTH_USER) json_out(401, ['error' => 'Sign in required.']);
    return $AUTH_USER;
}

function require_mod(): array {
    $u = require_auth();
    if (!is_mod_role($u['role'] ?? 'member')) json_out(403, ['error' => 'Moderator access required.']);
    return $u;
}

function require_admin(): array {
    $u = require_auth();
    if (!is_admin_role($u['role'] ?? 'member')) json_out(403, ['error' => 'Admin access required.']);
    return $u;
}

// ============================================================================
// Upload & Media Helpers (Catbox.moe + local uploads/ fallback)
// ============================================================================

function is_safe_uploaded_file(string $filename): bool {
    global $UPLOADS_DIR;
    if ($filename === '' || basename($filename) !== $filename || str_contains($filename, '..')) return false;
    $ext = '.' . strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    if (!in_array($ext, IMAGE_EXTENSIONS, true) && !in_array($ext, AUDIO_EXTENSIONS, true)) return false;
    return is_file($UPLOADS_DIR . '/' . $filename);
}

function is_valid_catbox_url($raw): bool {
    if (!is_string($raw) || trim($raw) === '') return false;
    $parts = parse_url(trim($raw));
    if (!$parts || strtolower($parts['scheme'] ?? '') !== 'https') return false;
    $host = strtolower($parts['host'] ?? '');
    return $host === 'files.catbox.moe' || str_ends_with($host, '.catbox.moe');
}

function resolve_uploaded_media($obj, array $allowedExts): ?array {
    if (!is_array($obj)) return null;
    $clamp = function ($v, float $min, float $max, float $def): float {
        return is_numeric($v) ? min($max, max($min, (float)$v)) : $def;
    };
    $extra = [];
    if (isset($obj['scale']) || isset($obj['posX']) || isset($obj['posY'])) {
        $extra['scale'] = round($clamp($obj['scale'] ?? 1, 1.0, 2.5, 1.0), 2);
        $extra['posX'] = (int)round($clamp($obj['posX'] ?? 50, 0.0, 100.0, 50.0));
        $extra['posY'] = (int)round($clamp($obj['posY'] ?? 50, 0.0, 100.0, 50.0));
    }
    if (isset($obj['url']) && is_string($obj['url']) && is_valid_catbox_url($obj['url'])) {
        $urlStr = trim($obj['url']);
        $pathPart = (string)parse_url($urlStr, PHP_URL_PATH);
        $fn = basename($pathPart);
        $ext = '.' . strtolower(pathinfo($fn, PATHINFO_EXTENSION));
        if ($fn === '' || !in_array($ext, $allowedExts, true)) return null;
        return array_merge([
            'filename' => $fn,
            'originalName' => sanitize_text($obj['originalName'] ?? $fn, 120),
            'url' => $urlStr,
            'size' => (int)($obj['size'] ?? 0),
            'host' => 'catbox',
        ], $extra);
    }
    if (isset($obj['filename']) && is_string($obj['filename'])) {
        $fn = basename($obj['filename']);
        $ext = '.' . strtolower(pathinfo($fn, PATHINFO_EXTENSION));
        if (is_safe_uploaded_file($fn) && in_array($ext, $allowedExts, true)) {
            return array_merge([
                'filename' => $fn,
                'originalName' => sanitize_text($obj['originalName'] ?? $fn, 120),
                'url' => '/uploads/' . $fn,
                'size' => (int)($obj['size'] ?? 0),
            ], $extra);
        }
    }
    return null;
}

function matches_image_magic(string $buf): bool {
    if (strlen($buf) < 12) return false;
    if (substr($buf, 0, 3) === "\xFF\xD8\xFF") return true;
    if (substr($buf, 0, 8) === "\x89PNG\r\n\x1A\n") return true;
    $a6 = substr($buf, 0, 6);
    if ($a6 === 'GIF87a' || $a6 === 'GIF89a') return true;
    return substr($buf, 0, 4) === 'RIFF' && substr($buf, 8, 4) === 'WEBP';
}

function matches_mp3_magic(string $buf): bool {
    if (strlen($buf) < 4) return false;
    if (substr($buf, 0, 3) === 'ID3') return true;
    $b0 = ord($buf[0]);
    $b1 = ord($buf[1]);
    return $b0 === 0xFF && ($b1 & 0xE0) === 0xE0;
}

function upload_to_catbox(string $filePath, string $filename, string $mime): string {
    if (!function_exists('curl_init')) {
        throw new RuntimeException('cURL extension not available');
    }
    $apiUrl = getenv('CATBOX_API_URL') ?: 'https://catbox.moe/user/api.php';
    $userhash = getenv('CATBOX_USERHASH') ?: '';

    $post = [
        'reqtype' => 'fileupload',
        'fileToUpload' => new CURLFile($filePath, $mime, $filename),
    ];
    if ($userhash !== '') $post['userhash'] = $userhash;

    $ch = curl_init($apiUrl);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $post,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 60,
    ]);
    $resp = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    $text = trim((string)$resp);
    if ($resp === false || $code < 200 || $code >= 300 || !is_valid_catbox_url($text)) {
        throw new RuntimeException($text !== '' ? $text : ($err !== '' ? $err : "Catbox HTTP $code"));
    }
    return $text;
}

// ============================================================================
// Domain Helpers (Projects & Profiles)
// ============================================================================

function total_duration(array $project): float {
    $sum = 0.0;
    foreach (($project['tracks'] ?? []) as $t) {
        $versions = $t['versions'] ?? [];
        $active = null;
        foreach ($versions as $v) {
            if (($v['id'] ?? '') === ($t['activeVersionId'] ?? '')) {
                $active = $v;
                break;
            }
        }
        if (!$active && !empty($versions)) $active = $versions[0];
        if ($active && isset($active['duration']) && is_numeric($active['duration'])) {
            $sum += (float)$active['duration'];
        }
    }
    return round($sum, 1);
}

function read_notifications(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/notifications.json';
    if (!file_exists($path)) return ['notifications' => []];
    $parsed = json_decode((string)file_get_contents($path), true);
    return is_array($parsed) && isset($parsed['notifications']) && is_array($parsed['notifications'])
        ? $parsed : ['notifications' => []];
}

function write_notifications(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/notifications.json', $data);
}

function add_notification(string $recipient, string $actor, string $type, string $title, string $body = '', string $link = '#/'): void {
    $rec = strtolower(sanitize_handle($recipient, ''));
    $act = sanitize_handle($actor, '');
    if ($rec === '' || $act === '' || $rec === strtolower($act)) return;
    $ndb = read_notifications();
    array_unshift($ndb['notifications'], [
        'id' => 'nt_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(3)),
        'recipient' => $rec,
        'actor' => $act,
        'type' => $type,
        'title' => sanitize_text($title, 160),
        'body' => sanitize_text($body, 280),
        'link' => sanitize_text($link, 240) ?: '#/',
        'read' => false,
        'createdAt' => iso_now(),
    ]);
    if (count($ndb['notifications']) > 500) {
        $ndb['notifications'] = array_slice($ndb['notifications'], 0, 500);
    }
    write_notifications($ndb);
}

function notify_mentions(string $text, string $actor, string $contextTitle, string $link, array $excludeLower = []): void {
    if ($text === '' || !preg_match_all('/(?:^|[^a-zA-Z0-9._-])@([a-zA-Z0-9._-]{3,24})\b/', $text, $m)) return;
    $adb = read_accounts();
    $known = [];
    foreach ($adb['accounts'] ?? [] as $acc) {
        $h = (string)($acc['handle'] ?? '');
        if ($h !== '') $known[strtolower($h)] = $h;
    }
    $sent = array_flip(array_map('strtolower', $excludeLower));
    $sent[strtolower($actor)] = true;
    foreach ($m[1] as $rawHandle) {
        $key = strtolower($rawHandle);
        if (isset($sent[$key]) || !isset($known[$key])) continue;
        $sent[$key] = true;
        add_notification($known[$key], $actor, 'mention', '@' . $actor . ' mentioned you in ' . $contextTitle, $text, $link);
        if (count($sent) >= 12) break;
    }
}

function notify_moderators(string $actor, string $type, string $title, string $body = '', string $link = '#/mod'): void {
    $adb = read_accounts();
    foreach ($adb['accounts'] ?? [] as $acc) {
        if (!empty($acc['suspended']) || !is_mod_role($acc['role'] ?? 'member')) continue;
        $h = (string)($acc['handle'] ?? '');
        if ($h !== '') {
            add_notification($h, $actor ?: $h, $type, $title, $body, $link);
        }
    }
}

function read_messages(): array {
    global $DATA_DIR;
    $path = $DATA_DIR . '/messages.json';
    if (!file_exists($path)) return ['messages' => []];
    $parsed = json_decode((string)file_get_contents($path), true);
    return is_array($parsed) && isset($parsed['messages']) && is_array($parsed['messages'])
        ? $parsed : ['messages' => []];
}

function write_messages(array $data): void {
    global $DATA_DIR;
    write_json_atomic($DATA_DIR . '/messages.json', $data);
}

function split_contributors_list($raw): array {
    if (is_array($raw)) return $raw;
    if (!is_string($raw)) return [];
    $items = [];
    $cur = '';
    $depth = 0;
    $len = strlen($raw);
    for ($i = 0; $i < $len; $i++) {
        $ch = $raw[$i];
        if ($ch === '(') {
            $depth++;
        } elseif ($ch === ')' && $depth > 0) {
            $depth--;
        }
        if ($depth === 0 && ($ch === ',' || $ch === ';' || $ch === "\n")) {
            if (trim($cur) !== '') $items[] = trim($cur);
            $cur = '';
            continue;
        }
        $cur .= $ch;
    }
    if (trim($cur) !== '') $items[] = trim($cur);
    return $items;
}

function parse_contributors_with_roles($raw, string $ownerHandle): array {
    $ownerKey = strtolower($ownerHandle);
    $arr = split_contributors_list($raw);
    $out = [];
    $roles = [];
    $seen = [];
    foreach ($arr as $item) {
        if (!is_scalar($item)) continue;
        $str = trim((string)$item);
        if ($str === '') continue;
        $role = '';
        $handlePart = $str;
        if (preg_match('/^@?([a-zA-Z0-9._-]{1,32})\s*\(([^)]+)\)\s*$/u', $str, $m)) {
            $handlePart = $m[1];
            $role = sanitize_text($m[2], 32);
        } elseif (preg_match('/^@?([a-zA-Z0-9._-]{1,32})\s*:\s*(.+)$/u', $str, $m)) {
            $handlePart = $m[1];
            $role = sanitize_text($m[2], 32);
        } elseif (preg_match('/^@?([a-zA-Z0-9._-]{1,32})\s+-\s+(.+)$/u', $str, $m)) {
            $handlePart = $m[1];
            $role = sanitize_text($m[2], 32);
        }
        $h = sanitize_handle(ltrim($handlePart, '@'), '');
        $key = strtolower($h);
        if ($h === '' || !preg_match(HANDLE_RE, $h) || $key === $ownerKey || isset($seen[$key])) continue;
        $seen[$key] = true;
        $out[] = $h;
        if ($role !== '') $roles[$key] = $role;
        if (count($out) >= 12) break;
    }
    return ['contributors' => $out, 'roles' => $roles];
}

function parse_contributors($raw, string $ownerHandle): array {
    return parse_contributors_with_roles($raw, $ownerHandle)['contributors'];
}

function is_contributor(array $project, string $userLower): bool {
    if ($userLower === '' || empty($project['contributors']) || !is_array($project['contributors'])) return false;
    foreach ($project['contributors'] as $c) {
        if (strtolower((string)$c) === $userLower) return true;
    }
    return false;
}

function summarize_project(array $project, ?array $modData = null): array {
    $mdb = $modData ?? read_moderation();
    $featuredSet = array_flip($mdb['featuredProjectIds'] ?? []);
    $project['title'] = censor_text((string)($project['title'] ?? ''));
    $project['artist'] = censor_text((string)($project['artist'] ?? ''));
    $project['notes'] = censor_text((string)($project['notes'] ?? ''));
    $project['genre'] = censor_text((string)($project['genre'] ?? ''));
    $project['description'] = censor_text((string)($project['description'] ?? ''));
    $latestVerLabel = '';
    $latestVerTs = 0;
    $commentCount = 0;
    $latestCommentTs = 0;
    $latestCommentAuthor = '';
    if (is_array($project['tracks'] ?? null)) {
        foreach ($project['tracks'] as &$tr) {
            if (!is_array($tr)) continue;
            $tr['title'] = censor_text((string)($tr['title'] ?? ''));
            if (isset($tr['notes'])) $tr['notes'] = censor_text((string)$tr['notes']);
            if (is_array($tr['versions'] ?? null)) {
                foreach ($tr['versions'] as &$ver) {
                    if (!is_array($ver)) continue;
                    $ver['votes'] = array_values(array_unique(array_filter(array_map(
                        static fn($vh) => strtolower(trim((string)$vh)),
                        is_array($ver['votes'] ?? null) ? $ver['votes'] : []
                    ))));
                    $ts = strtotime((string)($ver['createdAt'] ?? '')) ?: 0;
                    if ($ts >= $latestVerTs && !empty($ver['label'])) {
                        $latestVerTs = $ts;
                        $latestVerLabel = censor_text((string)$ver['label']);
                    }
                }
                unset($ver);
            }
            if (is_array($tr['comments'] ?? null)) {
                foreach ($tr['comments'] as &$cm) {
                    if (!is_array($cm)) continue;
                    $commentCount++;
                    $cts = strtotime((string)($cm['createdAt'] ?? '')) ?: 0;
                    if ($cts >= $latestCommentTs && !empty($cm['author'])) {
                        $latestCommentTs = $cts;
                        $latestCommentAuthor = (string)$cm['author'];
                    }
                    if (isset($cm['body'])) $cm['body'] = censor_text((string)$cm['body']);
                    if (isset($cm['text'])) $cm['text'] = censor_text((string)$cm['text']);
                }
                unset($cm);
            }
        }
        unset($tr);
    }
    $cleanRoles = [];
    if (is_array($project['contributorRoles'] ?? null)) {
        foreach ($project['contributorRoles'] as $k => $r) {
            if (!is_scalar($r)) continue;
            $cr = censor_text((string)$r);
            if ($cr !== '') $cleanRoles[strtolower((string)$k)] = $cr;
        }
    }
    $trackCount = count($project['tracks'] ?? []);
    $createdTs = strtotime((string)($project['createdAt'] ?? '')) ?: 0;
    if ($latestCommentTs > $latestVerTs && $latestCommentAuthor !== '') {
        $activityText = 'note by @' . $latestCommentAuthor;
    } elseif ($latestVerLabel !== '' && $latestVerTs > $createdTs + 5) {
        $activityText = 'uploaded ' . $latestVerLabel;
    } elseif ($trackCount > 0) {
        $activityText = 'added ' . $trackCount . ($trackCount === 1 ? ' track' : ' tracks');
    } else {
        $activityText = 'created project';
    }
    $cleanReposts = [];
    foreach (is_array($project['reposts'] ?? null) ? $project['reposts'] : [] as $rp) {
        if (!is_array($rp) || empty($rp['handle'])) continue;
        $cleanReposts[] = [
            'handle' => (string)$rp['handle'],
            'note' => censor_text((string)($rp['note'] ?? '')),
            'createdAt' => (string)($rp['createdAt'] ?? ''),
        ];
    }
    $project['contributors'] = is_array($project['contributors'] ?? null) ? $project['contributors'] : [];
    $project['contributorRoles'] = (object)$cleanRoles;
    $project['reposts'] = $cleanReposts;
    $project['featured'] = isset($featuredSet[$project['id'] ?? '']);
    $project['isPotd'] = ($mdb['potdProjectId'] ?? null) === ($project['id'] ?? '');
    $project['latestVersionLabel'] = $latestVerLabel;
    $project['activityText'] = $activityText;
    $project['commentCount'] = $commentCount;
    $project['trackCount'] = $trackCount;
    $project['totalDuration'] = total_duration($project);
    return $project;
}

function can_view_project(array $project, string $user, string $key, bool $isMod = false): bool {
    if ($isMod) return true;
    $u = strtolower(trim($user));
    if (($project['visibility'] ?? 'private') === 'public') return true;
    if ($u !== '' && (strtolower((string)($project['owner'] ?? '')) === $u || is_contributor($project, $u))) return true;
    if (($project['visibility'] ?? '') === 'unlisted' && $key !== '' && $key === ($project['shareKey'] ?? '')) return true;
    return false;
}

function &ensure_profile(array &$pdb, string $rawHandle): array {
    $handle = sanitize_handle($rawHandle, 'you');
    $key = strtolower($handle);
    foreach ($pdb['profiles'] as &$p) {
        if (strtolower((string)($p['handle'] ?? '')) === $key) {
            return $p;
        }
    }
    unset($p);
    $pdb['profiles'][] = [
        'handle' => $handle,
        'displayName' => $handle,
        'bio' => '',
        'gear' => '',
        'location' => '',
        'avatar' => null,
        'featuredProjectId' => null,
        'links' => [],
        'followers' => [],
        'joinedAt' => iso_now(),
    ];
    $lastIdx = count($pdb['profiles']) - 1;
    return $pdb['profiles'][$lastIdx];
}

function build_profile_summary(array $profile, array $allProfiles, array $allProjects, string $viewerHandle = ''): array {
    $key = strtolower((string)($profile['handle'] ?? ''));
    $viewer = strtolower(trim($viewerHandle));
    $publicProjects = array_values(array_filter(
        $allProjects,
        fn($pr) => strtolower((string)($pr['owner'] ?? '')) === $key && ($pr['visibility'] ?? '') === 'public'
    ));
    $allOwned = array_values(array_filter(
        $allProjects,
        fn($pr) => strtolower((string)($pr['owner'] ?? '')) === $key
    ));
    $following = [];
    foreach ($allProfiles as $p) {
        $followers = array_map('strtolower', $p['followers'] ?? []);
        if (in_array($key, $followers, true)) {
            $following[] = $p['handle'];
        }
    }
    $featured = null;
    if (!empty($profile['featuredProjectId'])) {
        foreach ($allProjects as $pr) {
            if (($pr['id'] ?? '') === $profile['featuredProjectId']
                && strtolower((string)($pr['owner'] ?? '')) === $key
                && (($pr['visibility'] ?? '') === 'public' || $viewer === $key)) {
                $featured = summarize_project($pr);
                break;
            }
        }
    }
    $visibleOwned = ($viewer !== '' && $viewer === $key) ? $allOwned : $publicProjects;
    $trackCount = 0;
    foreach ($visibleOwned as $pr) {
        $trackCount += is_array($pr['tracks'] ?? null) ? count($pr['tracks']) : 0;
    }
    $followersList = array_values(array_unique(array_filter(array_map(
        fn($f) => strtolower((string)$f),
        is_array($profile['followers'] ?? null) ? $profile['followers'] : []
    ))));
    $links = array_map(static function ($lnk) {
        if (is_array($lnk) && isset($lnk['label'])) {
            $lnk['label'] = censor_text((string)$lnk['label']);
        }
        return $lnk;
    }, is_array($profile['links'] ?? null) ? $profile['links'] : []);
    return [
        'handle' => $profile['handle'],
        'displayName' => censor_text((string)($profile['displayName'] ?: $profile['handle'])),
        'bio' => censor_text((string)($profile['bio'] ?? '')),
        'gear' => censor_text((string)($profile['gear'] ?? '')),
        'location' => censor_text((string)($profile['location'] ?? '')),
        'avatar' => $profile['avatar'] ?? null,
        'featuredProjectId' => $profile['featuredProjectId'] ?? null,
        'featuredProject' => $featured,
        'links' => $links,
        'followerCount' => count($followersList),
        'followingCount' => count($following),
        'following' => $following,
        'isFollowing' => $viewer !== '' && in_array($viewer, $followersList, true),
        'isSelf' => $viewer !== '' && $viewer === $key,
        'projectCount' => count($visibleOwned),
        'publicProjectCount' => count($publicProjects),
        'totalProjectCount' => count($allOwned),
        'trackCount' => $trackCount,
        'joinedAt' => $profile['joinedAt'] ?? null,
    ];
}

// ============================================================================
// Routing
// ============================================================================

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'POST') {
    $ov = strtoupper(trim((string)($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] ?? '')));
    if ($ov === 'PATCH' || $ov === 'DELETE') $method = $ov;
}
$path = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$apiPos = strpos($path, '/api/');
if ($apiPos !== false && $apiPos > 0) {
    $path = substr($path, $apiPos);
}

if ($method === 'GET' && $path === '/api/health') {
    json_out(200, ['status' => 'ok', 'app' => 'ephoria-projects-php']);
}

// Upload (.mp3 + images -> Catbox.moe with local uploads/ fallback)
if ($method === 'POST' && $path === '/api/upload') {
    require_auth();
    $img = $_FILES['image'] ?? null;
    $aud = $_FILES['audio'] ?? null;
    if ((!$img || ($img['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE)
        && (!$aud || ($aud['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE)) {
        json_out(400, ['error' => 'No file provided.']);
    }

    $imgMeta = null;
    if ($img && ($img['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
        if ($img['error'] !== UPLOAD_ERR_OK) json_out(400, ['error' => 'Image upload failed (check PHP upload_max_filesize).']);
        $ext = '.' . strtolower(pathinfo((string)$img['name'], PATHINFO_EXTENSION));
        $mime = strtolower((string)($img['type'] ?? ''));
        if (!in_array($ext, IMAGE_EXTENSIONS, true) || ($mime !== '' && !in_array($mime, IMAGE_MIMES, true))) {
            json_out(400, ['error' => "Images only (.jpg, .jpeg, .png, .webp, .gif). Got $ext."]);
        }
        if ((int)$img['size'] > MAX_IMAGE_BYTES) json_out(400, ['error' => 'Image exceeds 5 MB limit.']);
        $buf = (string)file_get_contents($img['tmp_name']);
        if (!matches_image_magic($buf)) json_out(400, ['error' => 'Invalid image file header.']);
        $safeExt = $ext === '.jpeg' ? '.jpg' : $ext;
        $imgMeta = [
            'tmp' => $img['tmp_name'],
            'buf' => $buf,
            'mime' => $mime ?: 'image/png',
            'filename' => 'cov-' . time() . '-' . bin2hex(random_bytes(5)) . $safeExt,
            'originalName' => sanitize_text(basename((string)$img['name']), 120),
            'size' => (int)$img['size'],
        ];
    }

    $audMeta = null;
    if ($aud && ($aud['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
        if ($aud['error'] !== UPLOAD_ERR_OK) json_out(400, ['error' => 'Audio upload failed (check PHP upload_max_filesize).']);
        $ext = '.' . strtolower(pathinfo((string)$aud['name'], PATHINFO_EXTENSION));
        $mime = strtolower((string)($aud['type'] ?? ''));
        if (!in_array($ext, AUDIO_EXTENSIONS, true)) {
            json_out(400, ['error' => "Direct audio uploads accept .mp3 only (got $ext). Share WAV/FLAC stems via External Links."]);
        }
        if ($mime !== '' && !in_array($mime, AUDIO_MIMES, true)) {
            json_out(400, ['error' => "Unsupported audio MIME type ($mime). .mp3 only."]);
        }
        if ((int)$aud['size'] > MAX_AUDIO_BYTES) json_out(400, ['error' => 'Audio exceeds 25 MB limit.']);
        $buf = (string)file_get_contents($aud['tmp_name']);
        if (!matches_mp3_magic($buf)) json_out(400, ['error' => 'File content is not a valid .mp3 audio file.']);
        $audMeta = [
            'tmp' => $aud['tmp_name'],
            'buf' => $buf,
            'mime' => 'audio/mpeg',
            'filename' => 'trk-' . time() . '-' . bin2hex(random_bytes(5)) . '.mp3',
            'originalName' => sanitize_text(basename((string)$aud['name']), 120),
            'size' => (int)$aud['size'],
        ];
    }

    $result = ['image' => null, 'audio' => null];
    $strictCatbox = getenv('CATBOX_STRICT') === '1';

    try {
        if ($imgMeta) {
            try {
                $catUrl = upload_to_catbox($imgMeta['tmp'], $imgMeta['filename'], $imgMeta['mime']);
                $catFn = basename((string)parse_url($catUrl, PHP_URL_PATH));
                $result['image'] = [
                    'filename' => $catFn,
                    'originalName' => $imgMeta['originalName'],
                    'url' => $catUrl,
                    'size' => $imgMeta['size'],
                    'host' => 'catbox',
                ];
            } catch (Throwable $e) {
                if ($strictCatbox) throw $e;
                file_put_contents($UPLOADS_DIR . '/' . $imgMeta['filename'], $imgMeta['buf']);
                $result['image'] = [
                    'filename' => $imgMeta['filename'],
                    'originalName' => $imgMeta['originalName'],
                    'url' => '/uploads/' . $imgMeta['filename'],
                    'size' => $imgMeta['size'],
                    'host' => 'local',
                ];
            }
        }
        if ($audMeta) {
            try {
                $catUrl = upload_to_catbox($audMeta['tmp'], $audMeta['filename'], $audMeta['mime']);
                $catFn = basename((string)parse_url($catUrl, PHP_URL_PATH));
                $result['audio'] = [
                    'filename' => $catFn,
                    'originalName' => $audMeta['originalName'],
                    'url' => $catUrl,
                    'size' => $audMeta['size'],
                    'duration' => null,
                    'peaks' => generate_peaks($catFn),
                    'host' => 'catbox',
                ];
            } catch (Throwable $e) {
                if ($strictCatbox) throw $e;
                file_put_contents($UPLOADS_DIR . '/' . $audMeta['filename'], $audMeta['buf']);
                $result['audio'] = [
                    'filename' => $audMeta['filename'],
                    'originalName' => $audMeta['originalName'],
                    'url' => '/uploads/' . $audMeta['filename'],
                    'size' => $audMeta['size'],
                    'duration' => null,
                    'peaks' => generate_peaks($audMeta['filename']),
                    'host' => 'local',
                ];
            }
        }
        json_out(201, $result);
    } catch (Throwable $e) {
        json_out(502, ['error' => 'Catbox upload failed: ' . $e->getMessage()]);
    }
}

// Download (.mp3 local or Catbox proxy)
if ($method === 'GET' && preg_match('#^/api/download/([^/]+)$#', $path, $m)) {
    $safe = basename(urldecode($m[1]));
    $qUrl = (string)($_GET['url'] ?? '');
    if ($qUrl !== '' && is_valid_catbox_url($qUrl)) {
        $ch = curl_init($qUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => 30,
        ]);
        $data = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $ct = (string)(curl_getinfo($ch, CURLINFO_CONTENT_TYPE) ?: 'audio/mpeg');
        curl_close($ch);
        if ($data === false || $code < 200 || $code >= 300) {
            json_out(404, ['error' => 'File not found on Catbox.']);
        }
        $dlName = str_replace('"', '', sanitize_text(basename((string)($_GET['name'] ?? $safe)), 120));
        header('Content-Type: ' . $ct);
        header('Content-Disposition: attachment; filename="' . $dlName . '"');
        echo $data;
        exit;
    }
    if (!is_safe_uploaded_file($safe)) json_out(404, ['error' => 'File not found.']);
    $full = $UPLOADS_DIR . '/' . $safe;
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="' . $safe . '"');
    header('Content-Length: ' . filesize($full));
    readfile($full);
    exit;
}

// Projects list
if ($method === 'GET' && $path === '/api/projects') {
    $db = read_db();
    $adb = read_accounts();
    $mdb = read_moderation();
    $suspended = get_suspended_handle_map($adb);
    $user = strtolower((string)($AUTH_USER['handle'] ?? ''));
    $view = (string)($_GET['view'] ?? 'all');
    $followed = [];
    if ($user !== '') {
        $pdb = read_profiles();
        foreach ($pdb['profiles'] as $p) {
            $fl = array_map('strtolower', $p['followers'] ?? []);
            if (in_array($user, $fl, true)) {
                $followed[strtolower((string)$p['handle'])] = true;
            }
        }
    }

    $allCount = 0; $followingCount = 0; $mineCount = 0;
    $publicIds = [];
    $list = [];
    foreach ($db['projects'] as $p) {
        $owner = strtolower((string)($p['owner'] ?? ''));
        $isNotSuspended = !isset($suspended[$owner]);
        $isPub = $isNotSuspended && (($p['visibility'] ?? '') === 'public');
        if ($isPub) $publicIds[(string)($p['id'] ?? '')] = true;
        $isCollab = $user !== '' && is_contributor($p, $user);
        $isMine = ($user !== '' && $owner === $user) || $isCollab;
        $hasFollowedContrib = false;
        if ($user !== '' && $isPub && !empty($p['contributors']) && is_array($p['contributors'])) {
            foreach ($p['contributors'] as $ch) {
                if (isset($followed[strtolower((string)$ch)])) { $hasFollowedContrib = true; break; }
            }
        }
        $followedRepost = null;
        if ($user !== '' && $isPub && !empty($p['reposts']) && is_array($p['reposts'])) {
            foreach ($p['reposts'] as $rp) {
                $rh = strtolower((string)($rp['handle'] ?? ''));
                if ($rh !== '' && isset($followed[$rh])) {
                    $followedRepost = $rp;
                }
            }
        }
        $isFol = $user !== '' && $isPub && (isset($followed[$owner]) || $hasFollowedContrib || $followedRepost !== null);
        if ($isNotSuspended && ($isPub || $isMine)) $allCount++;
        if ($isFol) $followingCount++;
        if ($isMine) $mineCount++;

        if ($view === 'mine' && $isMine) $list[] = $p;
        elseif ($view === 'following' && $isFol) {
            if (!isset($followed[$owner]) && !$hasFollowedContrib && $followedRepost !== null) {
                $p['repostedBy'] = $followedRepost;
            }
            $list[] = $p;
        }
        elseif ($view === 'public' && $isPub) $list[] = $p;
        elseif ($view !== 'mine' && $view !== 'following' && $view !== 'public' && $isNotSuspended && ($isPub || $isMine)) $list[] = $p;
    }

    usort($list, fn($a, $b) => strtotime((string)($b['updatedAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['updatedAt'] ?? $a['createdAt'])));
    $featuredIds = array_values(array_filter(
        $mdb['featuredProjectIds'] ?? [],
        static fn($id) => isset($publicIds[(string)$id])
    ));
    $potdId = !empty($mdb['potdProjectId']) && isset($publicIds[(string)$mdb['potdProjectId']]) ? $mdb['potdProjectId'] : null;

    json_out(200, [
        'projects' => array_map(static fn($p) => summarize_project($p, $mdb), $list),
        'moderation' => ['featuredIds' => $featuredIds, 'potdProjectId' => $potdId],
        'counts' => [
            'all' => $allCount,
            'following' => $followingCount,
            'mine' => $mineCount,
            'public' => count($publicIds),
        ],
    ]);
}

// Create project
if ($method === 'POST' && $path === '/api/projects') {
    $u = require_auth();
    $b = read_json_body();
    $title = sanitize_text($b['title'] ?? 'untitled project', 100) ?: 'untitled project';
    $owner = $u['handle'];
    $artist = sanitize_text($b['artist'] ?? $owner, 60) ?: $owner;
    $description = sanitize_text($b['description'] ?? '', 2000);
    $vis = in_array($b['visibility'] ?? '', VALID_VISIBILITY, true) ? $b['visibility'] : 'private';
    $allowDl = ($b['allowDownload'] ?? true) !== false;
    $parsedContrib = parse_contributors_with_roles($b['contributors'] ?? [], $owner);
    $contributors = $parsedContrib['contributors'];
    $contributorRoles = $parsedContrib['roles'];
    $cover = resolve_uploaded_media($b['cover'] ?? null, IMAGE_EXTENSIONS);

    $nowIso = iso_now();
    $project = [
        'id' => 'pr_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'title' => $title,
        'artist' => $artist,
        'owner' => $owner,
        'contributors' => $contributors,
        'contributorRoles' => $contributorRoles,
        'description' => $description,
        'visibility' => $vis,
        'shareKey' => bin2hex(random_bytes(5)),
        'allowDownload' => $allowDl,
        'cover' => $cover,
        'links' => [],
        'tracks' => [],
        'createdAt' => $nowIso,
        'updatedAt' => $nowIso,
    ];
    $db = read_db();
    array_unshift($db['projects'], $project);
    write_db($db);
    foreach ($contributors as $ch) {
        add_notification($ch, $owner, 'contributor', "@$owner tagged you as a contributor", $project['title'], '#/p/' . $project['id']);
    }
    if ($description !== '') {
        notify_mentions($description, $owner, $project['title'], '#/p/' . $project['id'], $contributors);
    }
    json_out(201, ['project' => summarize_project($project)]);
}

// Single project GET / PATCH / DELETE
if (preg_match('#^/api/projects/([^/]+)$#', $path, $m)) {
    $pid = urldecode($m[1]);
    $db = read_db();
    $idx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Project not found.']);

    if ($method === 'GET') {
        $key = (string)($_GET['key'] ?? '');
        $isMod = is_mod_role($AUTH_USER['role'] ?? 'member');
        $suspended = get_suspended_handle_map();
        if (!$isMod && isset($suspended[strtolower((string)($db['projects'][$idx]['owner'] ?? ''))])) {
            json_out(403, ['error' => 'This project is unavailable.']);
        }
        if (!can_view_project($db['projects'][$idx], (string)($AUTH_USER['handle'] ?? ''), $key, $isMod)) {
            json_out(403, ['error' => 'This project is private or requires a valid share link.']);
        }
        json_out(200, ['project' => summarize_project($db['projects'][$idx])]);
    }

    if ($method === 'PATCH') {
        $u = require_auth();
        $b = read_json_body();
        $proj = &$db['projects'][$idx];
        if (strtolower((string)$proj['owner']) !== strtolower($u['handle'])) {
            json_out(403, ['error' => 'Only the project owner can edit this project.']);
        }
        if (isset($b['title']) && is_string($b['title'])) $proj['title'] = sanitize_text($b['title'], 100) ?: 'untitled project';
        if (isset($b['artist']) && is_string($b['artist'])) $proj['artist'] = sanitize_text($b['artist'], 60) ?: $proj['owner'];
        if (isset($b['description']) && is_string($b['description'])) $proj['description'] = sanitize_text($b['description'], 2000);
        if (isset($b['visibility']) && in_array($b['visibility'], VALID_VISIBILITY, true)) $proj['visibility'] = $b['visibility'];
        if (isset($b['allowDownload']) && is_bool($b['allowDownload'])) $proj['allowDownload'] = $b['allowDownload'];
        $newlyTagged = [];
        if (array_key_exists('contributors', $b)) {
            $existingContribs = is_array($proj['contributors'] ?? null) ? $proj['contributors'] : [];
            $prevSet = [];
            foreach ($existingContribs as $ec) {
                if (is_scalar($ec)) $prevSet[] = strtolower((string)$ec);
            }
            $parsedContrib = parse_contributors_with_roles($b['contributors'], (string)($proj['owner'] ?? ''));
            $next = $parsedContrib['contributors'];
            foreach ($next as $ch) {
                if (!in_array(strtolower((string)$ch), $prevSet, true)) $newlyTagged[] = $ch;
            }
            $proj['contributors'] = $next;
            $proj['contributorRoles'] = $parsedContrib['roles'];
        }
        if (array_key_exists('cover', $b)) {
            if ($b['cover'] === null) $proj['cover'] = null;
            else {
                $resCover = resolve_uploaded_media($b['cover'], IMAGE_EXTENSIONS);
                if ($resCover) $proj['cover'] = $resCover;
            }
        }
        if (isset($b['links']) && is_array($b['links'])) {
            $links = [];
            foreach (array_slice($b['links'], 0, 8) as $item) {
                $url = sanitize_text($item['url'] ?? '', 1000);
                if ($url === '') continue;
                if (!is_valid_url($url)) json_out(400, ['error' => "Invalid URL: $url"]);
                $plat = detect_platform($url);
                $links[] = ['label' => sanitize_text($item['label'] ?? '', 80) ?: $plat, 'url' => $url, 'platform' => $plat];
            }
            $proj['links'] = $links;
        }
        $proj['updatedAt'] = iso_now();
        write_db($db);
        $actorHandle = (string)($u['handle'] ?? '');
        $projTitle = (string)($proj['title'] ?? 'project');
        foreach ($newlyTagged as $ch) {
            add_notification((string)$ch, $actorHandle, 'contributor', '@' . $actorHandle . ' tagged you as a contributor', $projTitle, '#/p/' . $proj['id']);
        }
        json_out(200, ['project' => summarize_project($proj)]);
    }

    if ($method === 'DELETE') {
        $u = require_auth();
        $proj = $db['projects'][$idx];
        $isOwner = strtolower((string)$proj['owner']) === strtolower($u['handle']);
        $isMod = is_mod_role($u['role'] ?? 'member');
        if (!$isOwner && !$isMod) {
            json_out(403, ['error' => 'Only the project owner or a moderator can delete this project.']);
        }
        array_splice($db['projects'], $idx, 1);
        write_db($db);

        $mdb = read_moderation();
        $modChanged = false;
        if (in_array($proj['id'], $mdb['featuredProjectIds'], true)) {
            $mdb['featuredProjectIds'] = array_values(array_filter($mdb['featuredProjectIds'], static fn($fid) => $fid !== $proj['id']));
            $modChanged = true;
        }
        if (($mdb['potdProjectId'] ?? null) === $proj['id']) {
            $mdb['potdProjectId'] = null;
            $modChanged = true;
        }
        if (!$isOwner && $isMod) {
            append_audit_log($mdb, $u['handle'], 'delete_project', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', 'Removed project ' . $proj['id']);
            $modChanged = true;
            add_notification((string)$proj['owner'], $u['handle'], 'moderation', 'A moderator removed "' . ($proj['title'] ?? 'project') . '"', '', '#/');
        }
        if ($modChanged) write_moderation($mdb);
        json_out(200, ['ok' => true]);
    }
}

// Reorder tracks
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/tracks/reorder$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $db = read_db();
    $idx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$idx];
    if (strtolower((string)$proj['owner']) !== strtolower($u['handle'])) {
        json_out(403, ['error' => 'Only the project owner can reorder tracks.']);
    }
    $b = read_json_body();
    if (!isset($b['order']) || !is_array($b['order'])) json_out(400, ['error' => 'Invalid track order.']);
    $byId = [];
    foreach (($proj['tracks'] ?? []) as $t) $byId[$t['id']] = $t;
    $reordered = [];
    foreach ($b['order'] as $tid) {
        if (isset($byId[$tid])) { $reordered[] = $byId[$tid]; unset($byId[$tid]); }
    }
    foreach ($byId as $t) $reordered[] = $t;
    $proj['tracks'] = $reordered;
    $proj['updatedAt'] = iso_now();
    write_db($db);
    json_out(200, ['project' => summarize_project($proj)]);
}

// Add track
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/tracks$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $db = read_db();
    $idx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$idx];
    if (strtolower((string)$proj['owner']) !== strtolower($u['handle'])) {
        json_out(403, ['error' => 'Only the project owner can add tracks.']);
    }
    $b = read_json_body();
    $audio = resolve_uploaded_media($b['audio'] ?? null, AUDIO_EXTENSIONS);
    if (!$audio) json_out(400, ['error' => 'Upload a valid .mp3 file first.']);

    $fn = $audio['filename'];
    $vId = 'v_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2));
    $dur = isset($b['audio']['duration']) && is_numeric($b['audio']['duration']) && (float)$b['audio']['duration'] > 0
        ? (float)$b['audio']['duration'] : null;
    $rawPeaks = $b['audio']['peaks'] ?? null;
    $peaks = is_array($rawPeaks) && count($rawPeaks) >= 16
        ? array_values(array_map(static fn($v) => round(max(0.08, min(1.0, (float)$v)), 3), array_slice($rawPeaks, 0, 128)))
        : generate_peaks($fn);

    $track = [
        'id' => 'tr_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'title' => sanitize_text($b['title'] ?? preg_replace('/\.mp3$/i', '', $audio['originalName']), 100) ?: 'Untitled track',
        'bpm' => sanitize_text($b['bpm'] ?? '', 12),
        'key' => sanitize_text($b['key'] ?? '', 16),
        'notes' => sanitize_text($b['notes'] ?? '', 4000),
        'activeVersionId' => $vId,
        'versions' => [[
            'id' => $vId,
            'label' => sanitize_text($b['versionLabel'] ?? 'v1 · Initial mix', 60),
            'filename' => $fn,
            'originalName' => $audio['originalName'],
            'url' => $audio['url'],
            'size' => $audio['size'],
            'duration' => $dur,
            'peaks' => $peaks,
            'createdAt' => iso_now(),
        ]],
        'comments' => [],
    ];
    $proj['tracks'][] = $track;
    $proj['updatedAt'] = iso_now();
    write_db($db);
    json_out(201, ['project' => summarize_project($proj), 'track' => $track]);
}

// Add track version
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/tracks/([^/]+)/versions$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $tid = urldecode($m[2]);
    $db = read_db();
    $pIdx = null; $tIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    if (strtolower((string)$proj['owner']) !== strtolower($u['handle'])) {
        json_out(403, ['error' => 'Only the project owner can add versions.']);
    }
    foreach ($proj['tracks'] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);
    $b = read_json_body();
    $audio = resolve_uploaded_media($b['audio'] ?? null, AUDIO_EXTENSIONS);
    if (!$audio) json_out(400, ['error' => 'Upload a valid .mp3 file first.']);

    $fn = $audio['filename'];
    $nextNum = count($proj['tracks'][$tIdx]['versions'] ?? []) + 1;
    $dur = isset($b['audio']['duration']) && is_numeric($b['audio']['duration']) && (float)$b['audio']['duration'] > 0
        ? (float)$b['audio']['duration'] : null;
    $rawPeaks = $b['audio']['peaks'] ?? null;
    $peaks = is_array($rawPeaks) && count($rawPeaks) >= 16
        ? array_values(array_map(static fn($v) => round(max(0.08, min(1.0, (float)$v)), 3), array_slice($rawPeaks, 0, 128)))
        : generate_peaks($fn . $nextNum);

    $v = [
        'id' => 'v_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'label' => sanitize_text($b['label'] ?? "v{$nextNum} · Mix update", 60),
        'filename' => $fn,
        'originalName' => $audio['originalName'],
        'url' => $audio['url'],
        'size' => $audio['size'],
        'duration' => $dur,
        'peaks' => $peaks,
        'createdAt' => iso_now(),
    ];
    $proj['tracks'][$tIdx]['versions'][] = $v;
    $proj['tracks'][$tIdx]['activeVersionId'] = $v['id'];
    $proj['updatedAt'] = iso_now();
    write_db($db);
    json_out(201, ['project' => summarize_project($proj), 'version' => $v]);
}

// Track PATCH / DELETE
if (preg_match('#^/api/projects/([^/]+)/tracks/([^/]+)$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $tid = urldecode($m[2]);
    $db = read_db();
    $pIdx = null; $tIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    if (strtolower((string)$proj['owner']) !== strtolower($u['handle'])) {
        json_out(403, ['error' => 'Only the project owner can edit tracks.']);
    }
    foreach ($proj['tracks'] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);

    if ($method === 'PATCH') {
        $b = read_json_body();
        $tr = &$proj['tracks'][$tIdx];
        if (isset($b['title']) && is_string($b['title'])) $tr['title'] = sanitize_text($b['title'], 100) ?: $tr['title'];
        if (isset($b['bpm']) && is_string($b['bpm'])) $tr['bpm'] = sanitize_text($b['bpm'], 12);
        if (isset($b['key']) && is_string($b['key'])) $tr['key'] = sanitize_text($b['key'], 16);
        if (isset($b['notes']) && is_string($b['notes'])) $tr['notes'] = sanitize_text($b['notes'], 4000);
        if (isset($b['activeVersionId']) && is_string($b['activeVersionId'])) {
            foreach ($tr['versions'] as $v) {
                if (($v['id'] ?? '') === $b['activeVersionId']) {
                    $tr['activeVersionId'] = $v['id'];
                    break;
                }
            }
        }
        $proj['updatedAt'] = iso_now();
        write_db($db);
        json_out(200, ['project' => summarize_project($proj), 'track' => $tr]);
    }

    if ($method === 'DELETE') {
        array_splice($proj['tracks'], $tIdx, 1);
        $proj['updatedAt'] = iso_now();
        write_db($db);
        json_out(200, ['project' => summarize_project($proj)]);
    }
}

// Project Repost toggle
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/repost$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $db = read_db();
    $pIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    if (($proj['visibility'] ?? 'private') !== 'public') {
        json_out(403, ['error' => 'Only public projects can be reposted.']);
    }
    $b = read_json_body();
    $note = sanitize_text($b['note'] ?? '', 140);
    $meKey = strtolower($u['handle']);
    $reposts = is_array($proj['reposts'] ?? null) ? $proj['reposts'] : [];
    $existingIdx = null;
    foreach ($reposts as $idx => $rp) {
        if (strtolower((string)($rp['handle'] ?? '')) === $meKey) { $existingIdx = $idx; break; }
    }
    if ($existingIdx !== null) {
        array_splice($reposts, $existingIdx, 1);
        $reposted = false;
    } else {
        $reposts[] = ['handle' => $u['handle'], 'note' => $note, 'createdAt' => iso_now()];
        $reposted = true;
    }
    $proj['reposts'] = $reposts;
    write_db($db);
    if ($reposted) {
        add_notification((string)$proj['owner'], $u['handle'], 'repost', '@' . $u['handle'] . ' reposted ' . ($proj['title'] ?? 'your project'), $note, '#/p/' . $proj['id']);
    }
    json_out(200, ['project' => summarize_project($proj), 'reposted' => $reposted, 'repostCount' => count($reposts)]);
}

// Mix Version Vote toggle
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/tracks/([^/]+)/versions/([^/]+)/vote$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $tid = urldecode($m[2]);
    $vid = urldecode($m[3]);
    $db = read_db();
    $pIdx = null; $tIdx = null; $vIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    $b = read_json_body();
    if (!can_view_project($proj, $u['handle'], (string)($b['key'] ?? ''))) {
        json_out(403, ['error' => 'Access denied.']);
    }
    foreach ($proj['tracks'] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);
    foreach ($proj['tracks'][$tIdx]['versions'] ?? [] as $k => $ver) {
        if (($ver['id'] ?? '') === $vid) { $vIdx = $k; break; }
    }
    if ($vIdx === null) json_out(404, ['error' => 'Version not found.']);
    $meKey = strtolower($u['handle']);
    $votes = is_array($proj['tracks'][$tIdx]['versions'][$vIdx]['votes'] ?? null)
        ? array_values(array_map('strtolower', $proj['tracks'][$tIdx]['versions'][$vIdx]['votes']))
        : [];
    if (in_array($meKey, $votes, true)) {
        $votes = array_values(array_filter($votes, static fn($v) => $v !== $meKey));
        $voted = false;
    } else {
        $votes[] = $meKey;
        $voted = true;
    }
    $proj['tracks'][$tIdx]['versions'][$vIdx]['votes'] = $votes;
    write_db($db);
    if ($voted) {
        $verLabel = (string)($proj['tracks'][$tIdx]['versions'][$vIdx]['label'] ?? 'version');
        $trTitle = (string)($proj['tracks'][$tIdx]['title'] ?? 'track');
        add_notification((string)$proj['owner'], $u['handle'], 'vote', '@' . $u['handle'] . ' voted for ' . $verLabel . ' on ' . $trTitle, '', '#/p/' . $proj['id']);
    }
    json_out(200, ['project' => summarize_project($proj), 'voted' => $voted, 'voteCount' => count($votes)]);
}

// Track comments POST
if ($method === 'POST' && preg_match('#^/api/projects/([^/]+)/tracks/([^/]+)/comments$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $tid = urldecode($m[2]);
    $db = read_db();
    $pIdx = null; $tIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    $b = read_json_body();
    if (!can_view_project($proj, $u['handle'], (string)($b['key'] ?? ''))) {
        json_out(403, ['error' => 'Access denied.']);
    }
    foreach ($proj['tracks'] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);
    $text = sanitize_text($b['body'] ?? $b['text'] ?? '', 1000);
    if ($text === '') json_out(400, ['error' => 'Note cannot be empty.']);
    $commentsList = is_array($proj['tracks'][$tIdx]['comments'] ?? null) ? $proj['tracks'][$tIdx]['comments'] : [];
    $rawParentId = is_string($b['parentId'] ?? null) ? trim($b['parentId']) : '';
    $parentId = null;
    $parentAuthor = '';
    if ($rawParentId !== '') {
        foreach ($commentsList as $existingCm) {
            if (($existingCm['id'] ?? '') === $rawParentId) {
                $parentId = !empty($existingCm['parentId']) ? (string)$existingCm['parentId'] : $rawParentId;
                $parentAuthor = (string)($existingCm['author'] ?? '');
                break;
            }
        }
    }
    $rawTs = $b['timestamp'] ?? $b['timeSec'] ?? null;
    $ts = ($parentId === null && $rawTs !== null && $rawTs !== '' && is_numeric($rawTs))
        ? max(0, min(7200, (int)floor((float)$rawTs)))
        : null;
    $comment = [
        'id' => 'tc_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'author' => $u['handle'],
        'body' => $text,
        'timestamp' => $ts,
        'parentId' => $parentId,
        'createdAt' => iso_now(),
    ];
    if (!isset($proj['tracks'][$tIdx]['comments']) || !is_array($proj['tracks'][$tIdx]['comments'])) {
        $proj['tracks'][$tIdx]['comments'] = [];
    }
    $proj['tracks'][$tIdx]['comments'][] = $comment;
    $proj['updatedAt'] = iso_now();
    write_db($db);
    $trackTitle = (string)($proj['tracks'][$tIdx]['title'] ?? 'track');
    $notified = [(string)$proj['owner']];
    if ($parentId !== null && $parentAuthor !== '' && strtolower($parentAuthor) !== strtolower((string)$proj['owner'])) {
        add_notification($parentAuthor, $u['handle'], 'reply', '@' . $u['handle'] . ' replied to your note on ' . $trackTitle, $text, '#/p/' . $proj['id']);
        $notified[] = $parentAuthor;
    }
    add_notification((string)$proj['owner'], $u['handle'], 'comment', '@' . $u['handle'] . ($parentId !== null ? ' replied on ' : ' left a note on ') . $trackTitle, $text, '#/p/' . $proj['id']);
    notify_mentions($text, $u['handle'], $trackTitle, '#/p/' . $proj['id'], $notified);
    json_out(201, ['project' => summarize_project($proj), 'comment' => $comment]);
}

// Track comments DELETE
if ($method === 'DELETE' && preg_match('#^/api/projects/([^/]+)/tracks/([^/]+)/comments/([^/]+)$#', $path, $m)) {
    $u = require_auth();
    $pid = urldecode($m[1]);
    $tid = urldecode($m[2]);
    $cid = urldecode($m[3]);
    $db = read_db();
    $pIdx = null; $tIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    foreach ($proj['tracks'] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);
    $comments = &$proj['tracks'][$tIdx]['comments'];
    $cIdx = null;
    foreach ($comments as $k => $cm) {
        if (($cm['id'] ?? '') === $cid) { $cIdx = $k; break; }
    }
    if ($cIdx === null) json_out(404, ['error' => 'Comment not found.']);
    $targetCm = $comments[$cIdx];
    $actor = strtolower($u['handle']);
    $isAllowedOwner = strtolower((string)$targetCm['author']) === $actor || strtolower((string)$proj['owner']) === $actor;
    $isMod = is_mod_role($u['role'] ?? 'member');
    if (!$isAllowedOwner && !$isMod) {
        json_out(403, ['error' => 'Only the comment author, project owner, or a moderator can delete this note.']);
    }
    $comments = array_values(array_filter($comments, static fn($cm) => ($cm['id'] ?? '') !== $cid && ($cm['parentId'] ?? '') !== $cid));
    write_db($db);
    if (!$isAllowedOwner && $isMod) {
        $mdb = read_moderation();
        append_audit_log($mdb, $u['handle'], 'delete_comment', '@' . ($targetCm['author'] ?? '') . ' on ' . ($proj['title'] ?? ''), substr((string)($targetCm['body'] ?? ''), 0, 120));
        write_moderation($mdb);
    }
    json_out(200, ['project' => summarize_project($proj)]);
}

// Profiles list
if ($method === 'GET' && $path === '/api/profiles') {
    $pdb = read_profiles();
    $db = read_db();
    $adb = read_accounts();
    $suspended = get_suspended_handle_map($adb);
    $isMod = is_mod_role($AUTH_USER['role'] ?? 'member');
    $accByKey = [];
    foreach ($adb['accounts'] ?? [] as $a) {
        $accByKey[strtolower((string)($a['handle'] ?? ''))] = $a;
    }
    $viewer = (string)($AUTH_USER['handle'] ?? '');
    $q = strtolower(trim((string)($_GET['q'] ?? '')));
    $list = [];
    foreach ($pdb['profiles'] as $p) {
        $hk = strtolower((string)($p['handle'] ?? ''));
        if (!$isMod && isset($suspended[$hk])) continue;
        $summary = build_profile_summary($p, $pdb['profiles'], $db['projects'], $viewer);
        $acc = $accByKey[$hk] ?? null;
        $summary['suspended'] = !empty($acc['suspended']);
        $summary['role'] = $acc['role'] ?? 'member';
        $list[] = $summary;
    }
    if ($q !== '') {
        $list = array_values(array_filter($list, function ($p) use ($q) {
            return str_contains(strtolower($p['handle']), $q)
                || str_contains(strtolower($p['displayName']), $q)
                || str_contains(strtolower($p['bio']), $q)
                || str_contains(strtolower($p['gear']), $q)
                || str_contains(strtolower($p['location']), $q);
        }));
    }
    usort($list, fn($a, $b) => ($b['publicProjectCount'] <=> $a['publicProjectCount']) ?: ($b['followerCount'] <=> $a['followerCount']));
    json_out(200, ['profiles' => $list]);
}

// Follow toggle
if ($method === 'POST' && preg_match('#^/api/profiles/([^/]+)/follow$#', $path, $m)) {
    $u = require_auth();
    $viewerRaw = $u['handle'];
    $viewer = strtolower($viewerRaw);
    $targetHandle = sanitize_handle(urldecode($m[1]), '');
    $targetKey = strtolower($targetHandle);
    if ($targetKey === '') json_out(400, ['error' => 'Invalid producer handle.']);
    if ($viewer === $targetKey) json_out(400, ['error' => 'You cannot follow yourself.']);

    $pdb = read_profiles();
    ensure_profile($pdb, $viewerRaw);
    $target = &ensure_profile($pdb, $targetHandle);
    $followers = array_map('strtolower', $target['followers'] ?? []);
    $pos = array_search($viewer, $followers, true);
    $isFollowing = false;
    if ($pos !== false) {
        array_splice($target['followers'], $pos, 1);
    } else {
        $target['followers'][] = $viewer;
        $isFollowing = true;
    }
    write_profiles($pdb);
    if ($isFollowing) {
        add_notification((string)$target['handle'], $viewerRaw, 'follow', "@$viewerRaw started following you", '', '#/u/' . rawurlencode($viewerRaw));
    }
    json_out(200, ['isFollowing' => $isFollowing, 'followerCount' => count($target['followers'])]);
}

// Single profile GET / PATCH
if (preg_match('#^/api/profiles/([^/]+)$#', $path, $m)) {
    $targetHandle = sanitize_handle(urldecode($m[1]), '');
    if ($targetHandle === '') json_out(400, ['error' => 'Invalid producer handle.']);
    $targetKey = strtolower($targetHandle);
    $pdb = read_profiles();
    $db = read_db();
    $viewer = (string)($AUTH_USER['handle'] ?? '');

    if ($method === 'GET') {
        $adb = read_accounts();
        $suspendedMap = get_suspended_handle_map($adb);
        $isMod = is_mod_role($AUTH_USER['role'] ?? 'member');
        $targetAcc = null;
        foreach ($adb['accounts'] ?? [] as $a) {
            if (strtolower((string)($a['handle'] ?? '')) === $targetKey) { $targetAcc = $a; break; }
        }
        $isTargetSuspended = !empty($targetAcc['suspended']);
        $found = null;
        foreach ($pdb['profiles'] as $p) {
            if (strtolower((string)$p['handle']) === $targetKey) { $found = $p; break; }
        }
        $hasProjects = false;
        foreach ($db['projects'] as $pr) {
            if (strtolower((string)$pr['owner']) === $targetKey) { $hasProjects = true; break; }
        }
        if (!$found && !$hasProjects && $targetKey !== strtolower($viewer)) {
            json_out(404, ['error' => 'Producer profile not found.']);
        }
        if (!$found) {
            $found = &ensure_profile($pdb, $targetHandle);
            write_profiles($pdb);
        }
        $viewerKey = strtolower($viewer);
        $projects = ($isTargetSuspended && !$isMod)
            ? []
            : array_values(array_filter(
                $db['projects'],
                fn($pr) => strtolower((string)$pr['owner']) === $targetKey && (($pr['visibility'] ?? '') === 'public' || $viewerKey === $targetKey || $isMod)
            ));
        usort($projects, fn($a, $b) => strtotime((string)($b['updatedAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['updatedAt'] ?? $a['createdAt'])));
        $summarized = array_map('summarize_project', $projects);
        $featuredProject = null;
        $featuredId = (string)($found['featuredProjectId'] ?? '');
        if ($featuredId !== '' && (!$isTargetSuspended || $isMod)) {
            foreach ($summarized as $sp) {
                if (($sp['id'] ?? '') === $featuredId) { $featuredProject = $sp; break; }
            }
        }
        $followingList = [];
        $profByKey = [];
        foreach ($pdb['profiles'] as $p) {
            $pk = strtolower((string)($p['handle'] ?? ''));
            if ($pk !== '') $profByKey[$pk] = $p;
            if (!isset($suspendedMap[$pk]) && $pk !== $targetKey && in_array($targetKey, array_map('strtolower', $p['followers'] ?? []), true)) {
                $followingList[] = build_profile_summary($p, $pdb['profiles'], $db['projects'], $viewer);
            }
        }
        $followerKeys = array_values(array_unique(array_filter(array_map(
            fn($f) => strtolower((string)$f),
            is_array($found['followers'] ?? null) ? $found['followers'] : []
        ))));
        $followersList = [];
        foreach ($followerKeys as $fk) {
            if (!isset($suspendedMap[$fk]) && isset($profByKey[$fk])) {
                $followersList[] = build_profile_summary($profByKey[$fk], $pdb['profiles'], $db['projects'], $viewer);
            }
        }
        $profSummary = build_profile_summary($found, $pdb['profiles'], $db['projects'], $viewer);
        $profSummary['suspended'] = $isTargetSuspended;
        $profSummary['suspendedReason'] = ($isMod && $isTargetSuspended) ? (string)($targetAcc['suspendedReason'] ?? '') : '';
        $profSummary['role'] = $targetAcc['role'] ?? 'member';
        if ($isTargetSuspended && !$isMod) {
            $profSummary['projectCount'] = 0;
            $profSummary['publicProjectCount'] = 0;
            $profSummary['trackCount'] = 0;
        }
        json_out(200, [
            'profile' => $profSummary,
            'projects' => $summarized,
            'featuredProject' => $featuredProject,
            'followingList' => $followingList,
            'followersList' => $followersList,
        ]);
    }

    if ($method === 'PATCH') {
        $u = require_auth();
        if ($targetKey !== strtolower($u['handle'])) {
            json_out(403, ['error' => 'You can only edit your own profile.']);
        }
        $b = read_json_body();
        $profile = &ensure_profile($pdb, $u['handle']);
        if (isset($b['displayName']) && is_string($b['displayName'])) $profile['displayName'] = sanitize_text($b['displayName'], 60) ?: $profile['handle'];
        if (isset($b['bio']) && is_string($b['bio'])) $profile['bio'] = sanitize_text($b['bio'], 400);
        if (isset($b['gear']) && is_string($b['gear'])) $profile['gear'] = sanitize_text($b['gear'], 120);
        if (isset($b['location']) && is_string($b['location'])) $profile['location'] = sanitize_text($b['location'], 60);
        if (array_key_exists('avatar', $b)) {
            if ($b['avatar'] === null) $profile['avatar'] = null;
            else {
                $resAv = resolve_uploaded_media($b['avatar'], IMAGE_EXTENSIONS);
                if ($resAv) $profile['avatar'] = $resAv;
            }
        }
        if (isset($b['links']) && is_array($b['links'])) {
            $links = [];
            foreach (array_slice($b['links'], 0, 6) as $item) {
                $url = sanitize_text($item['url'] ?? '', 1000);
                if ($url === '') continue;
                if (!is_valid_url($url)) json_out(400, ['error' => "Invalid link URL: $url"]);
                $plat = detect_platform($url);
                $links[] = ['label' => sanitize_text($item['label'] ?? '', 60) ?: $plat, 'url' => $url, 'platform' => $plat];
            }
            $profile['links'] = $links;
        }
        if (array_key_exists('featuredProjectId', $b)) {
            if (!$b['featuredProjectId']) $profile['featuredProjectId'] = null;
            else {
                foreach ($db['projects'] as $pr) {
                    if (($pr['id'] ?? '') === $b['featuredProjectId'] && strtolower((string)$pr['owner']) === $targetKey) {
                        $profile['featuredProjectId'] = $pr['id'];
                        break;
                    }
                }
            }
        }
        write_profiles($pdb);
        json_out(200, ['profile' => build_profile_summary($profile, $pdb['profiles'], $db['projects'], $u['handle'])]);
    }
}

// ============================================================================
// Authentication & Session Management
// ============================================================================

if ($method === 'GET' && $path === '/api/auth/me') {
    get_effective_admin_setup_code();
    if (!$AUTH_USER) json_out(200, ['user' => null, 'profile' => null]);
    $pdb = read_profiles();
    $db = read_db();
    $p = &ensure_profile($pdb, $AUTH_USER['handle']);
    $modOpenReports = 0;
    if (is_mod_role($AUTH_USER['role'] ?? 'member')) {
        $mdb = read_moderation();
        foreach ($mdb['reports'] ?? [] as $r) {
            if (($r['status'] ?? '') === 'open') $modOpenReports++;
        }
    }
    json_out(200, [
        'user' => $AUTH_USER,
        'modOpenReports' => $modOpenReports,
        'profile' => build_profile_summary($p, $pdb['profiles'], $db['projects'], $AUTH_USER['handle']),
    ]);
}

if ($method === 'POST' && $path === '/api/auth/register') {
    $b = read_json_body();
    $handle = sanitize_text($b['handle'] ?? '', 24);
    $email = strtolower(sanitize_text($b['email'] ?? '', 160));
    $password = is_string($b['password'] ?? null) ? $b['password'] : '';
    $displayName = sanitize_text($b['displayName'] ?? $handle, 60) ?: $handle;

    if (!preg_match(HANDLE_RE, $handle)) {
        json_out(400, ['error' => 'Handle must be 3–24 characters using letters, numbers, dots, underscores, or hyphens.']);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        json_out(400, ['error' => 'Enter a valid email address.']);
    }
    if (strlen($password) < 8) {
        json_out(400, ['error' => 'Password must be at least 8 characters.']);
    }
    $adb = read_accounts();
    foreach ($adb['accounts'] as $a) {
        if (strtolower($a['handle']) === strtolower($handle)) json_out(409, ['error' => 'That handle is already taken.']);
        if (strtolower($a['email']) === $email) json_out(409, ['error' => 'An account with that email already exists.']);
    }

    $nowIso = iso_now();
    $account = [
        'id' => 'ac_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(3)),
        'handle' => $handle,
        'email' => $email,
        'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
        'role' => 'member',
        'createdAt' => $nowIso,
    ];
    $adb['accounts'][] = $account;
    write_accounts($adb);

    $pdb = read_profiles();
    $profile = &ensure_profile($pdb, $handle);
    $profile['displayName'] = $displayName;
    $profile['joinedAt'] = $nowIso;
    write_profiles($pdb);

    $db = read_db();
    create_session($account);
    json_out(201, [
        'user' => sanitize_account($account),
        'profile' => build_profile_summary($profile, $pdb['profiles'], $db['projects'], $handle),
    ]);
}

if ($method === 'POST' && $path === '/api/auth/login') {
    $b = read_json_body();
    $identifier = strtolower(sanitize_text($b['identifier'] ?? '', 160));
    $password = is_string($b['password'] ?? null) ? $b['password'] : '';
    if ($identifier === '' || $password === '') {
        json_out(400, ['error' => 'Enter your handle or email and password.']);
    }
    $adb = read_accounts();
    $account = null;
    foreach ($adb['accounts'] as $a) {
        if (strtolower($a['handle']) === $identifier || strtolower($a['email']) === $identifier) {
            $account = $a;
            break;
        }
    }
    if (!$account || !password_verify($password, (string)($account['passwordHash'] ?? ''))) {
        json_out(401, ['error' => 'Invalid handle/email or password.']);
    }
    if (!empty($account['suspended'])) {
        $reason = trim((string)($account['suspendedReason'] ?? ''));
        json_out(403, ['error' => $reason !== '' ? "Account suspended: $reason" : 'This account has been suspended.']);
    }
    $pdb = read_profiles();
    $profile = &ensure_profile($pdb, $account['handle']);
    write_profiles($pdb);
    $db = read_db();
    create_session($account);
    $modOpenReports = 0;
    if (is_mod_role($account['role'] ?? 'member')) {
        $mdb = read_moderation();
        foreach ($mdb['reports'] ?? [] as $r) {
            if (($r['status'] ?? '') === 'open') $modOpenReports++;
        }
    }
    json_out(200, [
        'user' => sanitize_account($account),
        'modOpenReports' => $modOpenReports,
        'profile' => build_profile_summary($profile, $pdb['profiles'], $db['projects'], $account['handle']),
    ]);
}

if ($method === 'POST' && $path === '/api/auth/logout') {
    revoke_current_session();
    json_out(200, ['ok' => true]);
}

if ($method === 'GET' && $path === '/api/auth/sessions') {
    $u = require_auth();
    $sdb = read_sessions();
    $now = time();
    $items = [];
    foreach ($sdb['sessions'] as $s) {
        if (($s['userId'] ?? '') === $u['id'] && strtotime((string)($s['expiresAt'] ?? '')) > $now) {
            $sid = get_session_id($s);
            $items[] = [
                'id' => $sid,
                'device' => parse_user_agent_label((string)($s['userAgent'] ?? '')),
                'createdAt' => $s['createdAt'] ?? null,
                'lastSeenAt' => $s['lastSeenAt'] ?? ($s['createdAt'] ?? null),
                'expiresAt' => $s['expiresAt'] ?? null,
                'isCurrent' => $sid === $AUTH_SESSION_ID,
            ];
        }
    }
    usort($items, function ($a, $b) {
        if ($a['isCurrent'] !== $b['isCurrent']) return $a['isCurrent'] ? -1 : 1;
        return strtotime((string)($b['lastSeenAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['lastSeenAt'] ?? $a['createdAt']));
    });
    json_out(200, ['sessions' => $items]);
}

if ($method === 'DELETE' && preg_match('#^/api/auth/sessions/([^/]+)$#', $path, $m)) {
    $u = require_auth();
    $targetId = urldecode($m[1]);
    $sdb = read_sessions();
    $found = null;
    foreach ($sdb['sessions'] as $i => $s) {
        if (($s['userId'] ?? '') === $u['id'] && get_session_id($s) === $targetId) {
            $found = $i;
            break;
        }
    }
    if ($found === null) json_out(404, ['error' => 'Session not found.']);
    $isCurrent = $targetId === $AUTH_SESSION_ID;
    array_splice($sdb['sessions'], $found, 1);
    write_sessions($sdb);
    if ($isCurrent) clear_session_cookie();
    json_out(200, ['ok' => true, 'revokedCurrent' => $isCurrent]);
}

if ($method === 'DELETE' && $path === '/api/auth/sessions') {
    $u = require_auth();
    $b = read_json_body();
    $keepCurrent = (($_GET['keepCurrent'] ?? '') === 'true') || (($b['keepCurrent'] ?? false) === true);
    if ($keepCurrent && $AUTH_SESSION_ID) {
        $sdb = read_sessions();
        $sdb['sessions'] = array_values(array_filter(
            $sdb['sessions'],
            fn($s) => ($s['userId'] ?? '') !== $u['id'] || get_session_id($s) === $AUTH_SESSION_ID
        ));
        write_sessions($sdb);
        json_out(200, ['ok' => true, 'keptCurrent' => true]);
    }
    revoke_all_user_sessions($u['id']);
    clear_session_cookie();
    json_out(200, ['ok' => true, 'keptCurrent' => false]);
}

function rename_handle_across_data(string $oldHandle, string $newHandle, string $userId): void {
    $oldKey = strtolower($oldHandle);
    $newKey = strtolower($newHandle);
    if ($oldKey === '' || $newKey === '') return;

    $sdb = read_sessions();
    $sChanged = false;
    foreach ($sdb['sessions'] as &$s) {
        if (($s['userId'] ?? '') === $userId || strtolower((string)($s['handle'] ?? '')) === $oldKey) {
            if (($s['handle'] ?? '') !== $newHandle) {
                $s['handle'] = $newHandle;
                $sChanged = true;
            }
        }
    }
    unset($s);
    if ($sChanged) write_sessions($sdb);

    $pdb = read_profiles();
    $pChanged = false;
    foreach ($pdb['profiles'] as &$p) {
        if (strtolower((string)($p['handle'] ?? '')) === $oldKey && ($p['handle'] ?? '') !== $newHandle) {
            $p['handle'] = $newHandle;
            $pChanged = true;
        }
        if (isset($p['followers']) && is_array($p['followers'])) {
            $nextFollowers = [];
            $seen = [];
            $fMod = false;
            foreach ($p['followers'] as $f) {
                $fk = strtolower((string)$f);
                $mapped = $fk === $oldKey ? $newKey : $fk;
                if ($fk === $oldKey) $fMod = true;
                if ($mapped !== '' && !isset($seen[$mapped])) {
                    $seen[$mapped] = true;
                    $nextFollowers[] = $mapped;
                }
            }
            if ($fMod || count($nextFollowers) !== count($p['followers'])) {
                $p['followers'] = $nextFollowers;
                $pChanged = true;
            }
        }
    }
    unset($p);
    if ($pChanged) write_profiles($pdb);

    $db = read_db();
    $dbChanged = false;
    foreach ($db['projects'] as &$pr) {
        if (strtolower((string)($pr['owner'] ?? '')) === $oldKey && ($pr['owner'] ?? '') !== $newHandle) {
            $pr['owner'] = $newHandle;
            $dbChanged = true;
        }
        if (strtolower((string)($pr['artist'] ?? '')) === $oldKey && ($pr['artist'] ?? '') !== $newHandle) {
            $pr['artist'] = $newHandle;
            $dbChanged = true;
        }
        if (isset($pr['contributors']) && is_array($pr['contributors'])) {
            $nextContrib = [];
            $seen = [];
            $cMod = false;
            foreach ($pr['contributors'] as $c) {
                $ck = strtolower((string)$c);
                $val = $ck === $oldKey ? $newHandle : $c;
                if ($ck === $oldKey && $c !== $newHandle) $cMod = true;
                $vk = strtolower((string)$val);
                if ($vk !== '' && !isset($seen[$vk])) {
                    $seen[$vk] = true;
                    $nextContrib[] = $val;
                }
            }
            if ($cMod || count($nextContrib) !== count($pr['contributors'])) {
                $pr['contributors'] = $nextContrib;
                $dbChanged = true;
            }
        }
        if (isset($pr['contributorRoles']) && is_array($pr['contributorRoles']) && array_key_exists($oldKey, $pr['contributorRoles'])) {
            $roleVal = $pr['contributorRoles'][$oldKey];
            unset($pr['contributorRoles'][$oldKey]);
            if (!array_key_exists($newKey, $pr['contributorRoles'])) {
                $pr['contributorRoles'][$newKey] = $roleVal;
            }
            $dbChanged = true;
        }
        if (isset($pr['reposts']) && is_array($pr['reposts'])) {
            foreach ($pr['reposts'] as &$r) {
                if (strtolower((string)($r['handle'] ?? '')) === $oldKey && ($r['handle'] ?? '') !== $newHandle) {
                    $r['handle'] = $newHandle;
                    $dbChanged = true;
                }
            }
            unset($r);
        }
        if (isset($pr['tracks']) && is_array($pr['tracks'])) {
            foreach ($pr['tracks'] as &$tr) {
                if (isset($tr['versions']) && is_array($tr['versions'])) {
                    foreach ($tr['versions'] as &$v) {
                        if (isset($v['votes']) && is_array($v['votes'])) {
                            $nextVotes = [];
                            $seen = [];
                            $vMod = false;
                            foreach ($v['votes'] as $vt) {
                                $vk = strtolower((string)$vt);
                                $mapped = $vk === $oldKey ? $newKey : $vk;
                                if ($vk === $oldKey) $vMod = true;
                                if ($mapped !== '' && !isset($seen[$mapped])) {
                                    $seen[$mapped] = true;
                                    $nextVotes[] = $mapped;
                                }
                            }
                            if ($vMod || count($nextVotes) !== count($v['votes'])) {
                                $v['votes'] = $nextVotes;
                                $dbChanged = true;
                            }
                        }
                    }
                    unset($v);
                }
                if (isset($tr['comments']) && is_array($tr['comments'])) {
                    foreach ($tr['comments'] as &$c) {
                        if (strtolower((string)($c['author'] ?? '')) === $oldKey && ($c['author'] ?? '') !== $newHandle) {
                            $c['author'] = $newHandle;
                            $dbChanged = true;
                        }
                    }
                    unset($c);
                }
            }
            unset($tr);
        }
    }
    unset($pr);
    if ($dbChanged) write_db($db);

    $ndb = read_notifications();
    $nChanged = false;
    $oldUserLink = '#/u/' . rawurlencode($oldHandle);
    $newUserLink = '#/u/' . rawurlencode($newHandle);
    $oldDmLink = '#/dm/' . rawurlencode($oldHandle);
    $newDmLink = '#/dm/' . rawurlencode($newHandle);
    foreach ($ndb['notifications'] as &$n) {
        if (strtolower((string)($n['recipient'] ?? '')) === $oldKey && ($n['recipient'] ?? '') !== $newKey) {
            $n['recipient'] = $newKey;
            $nChanged = true;
        }
        if (strtolower((string)($n['actor'] ?? '')) === $oldKey && ($n['actor'] ?? '') !== $newHandle) {
            $n['actor'] = $newHandle;
            $nChanged = true;
        }
        $lnk = (string)($n['link'] ?? '');
        if ($lnk === $oldUserLink || $lnk === '#/u/' . $oldHandle) {
            $n['link'] = $newUserLink;
            $nChanged = true;
        } elseif ($lnk === $oldDmLink || $lnk === '#/dm/' . $oldHandle) {
            $n['link'] = $newDmLink;
            $nChanged = true;
        }
    }
    unset($n);
    if ($nChanged) write_notifications($ndb);

    $mdb = read_messages();
    $mChanged = false;
    foreach ($mdb['messages'] as &$m) {
        if (strtolower((string)($m['from'] ?? '')) === $oldKey && ($m['from'] ?? '') !== $newHandle) {
            $m['from'] = $newHandle;
            $mChanged = true;
        }
        if (strtolower((string)($m['to'] ?? '')) === $oldKey && ($m['to'] ?? '') !== $newHandle) {
            $m['to'] = $newHandle;
            $mChanged = true;
        }
    }
    unset($m);
    if ($mChanged) write_messages($mdb);
}

if ($method === 'PATCH' && $path === '/api/auth/account') {
    $u = require_auth();
    $b = read_json_body();
    $adb = read_accounts();
    $idx = null;
    foreach ($adb['accounts'] as $i => $a) {
        if ($a['id'] === $u['id']) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Account not found.']);
    $account = &$adb['accounts'][$idx];
    $oldHandle = (string)$account['handle'];
    $changedHandle = false;
    $changedPw = false;

    if (isset($b['handle']) && is_string($b['handle'])) {
        $nextHandle = sanitize_text(ltrim(trim($b['handle']), '@'), 24);
        if (!preg_match(HANDLE_RE, $nextHandle)) {
            json_out(400, ['error' => 'Handle must be 3–24 characters using letters, numbers, dots, underscores, or hyphens.']);
        }
        $nextKey = strtolower($nextHandle);
        foreach ($adb['accounts'] as $a) {
            if ($a['id'] !== $account['id'] && strtolower($a['handle']) === $nextKey) {
                json_out(409, ['error' => 'That handle is already taken.']);
            }
        }
        if ($nextHandle !== $account['handle']) {
            $account['handle'] = $nextHandle;
            $changedHandle = true;
        }
    }

    if (isset($b['email']) && is_string($b['email'])) {
        $email = strtolower(sanitize_text($b['email'], 160));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_out(400, ['error' => 'Enter a valid email address.']);
        foreach ($adb['accounts'] as $a) {
            if ($a['id'] !== $account['id'] && strtolower($a['email']) === $email) {
                json_out(409, ['error' => 'That email is already used by another account.']);
            }
        }
        $account['email'] = $email;
    }

    if (!empty($b['newPassword'])) {
        $cur = is_string($b['currentPassword'] ?? null) ? $b['currentPassword'] : '';
        $next = is_string($b['newPassword']) ? $b['newPassword'] : '';
        if (!password_verify($cur, (string)$account['passwordHash'])) {
            json_out(403, ['error' => 'Current password is incorrect.']);
        }
        if (strlen($next) < 8) json_out(400, ['error' => 'New password must be at least 8 characters.']);
        $account['passwordHash'] = password_hash($next, PASSWORD_DEFAULT);
        $changedPw = true;
    }

    write_accounts($adb);
    if ($changedHandle) {
        rename_handle_across_data($oldHandle, (string)$account['handle'], (string)$account['id']);
    }
    if ($changedPw) {
        revoke_all_user_sessions($account['id']);
        create_session($account);
    }
    $pdb = read_profiles();
    $prof = ensure_profile($pdb, (string)$account['handle']);
    $db = read_db();
    json_out(200, [
        'user' => sanitize_account($account),
        'profile' => build_profile_summary($prof, $pdb['profiles'], $db['projects'], (string)$account['handle']),
    ]);
}

if ($method === 'DELETE' && $path === '/api/auth/account') {
    $u = require_auth();
    $b = read_json_body();
    $pw = is_string($b['password'] ?? null) ? $b['password'] : '';
    $adb = read_accounts();
    $idx = null;
    foreach ($adb['accounts'] as $i => $a) {
        if ($a['id'] === $u['id']) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Account not found.']);
    $account = $adb['accounts'][$idx];
    if (!password_verify($pw, (string)$account['passwordHash'])) {
        json_out(403, ['error' => 'Password is incorrect.']);
    }
    $handleKey = strtolower($account['handle']);
    array_splice($adb['accounts'], $idx, 1);
    write_accounts($adb);

    $pdb = read_profiles();
    $pdb['profiles'] = array_values(array_filter(
        $pdb['profiles'],
        fn($p) => strtolower((string)$p['handle']) !== $handleKey
    ));
    foreach ($pdb['profiles'] as &$p) {
        if (isset($p['followers']) && is_array($p['followers'])) {
            $p['followers'] = array_values(array_filter($p['followers'], fn($f) => strtolower((string)$f) !== $handleKey));
        }
    }
    unset($p);
    write_profiles($pdb);

    $db = read_db();
    $db['projects'] = array_values(array_filter(
        $db['projects'],
        fn($pr) => strtolower((string)$pr['owner']) !== $handleKey
    ));
    write_db($db);

    revoke_all_user_sessions($account['id']);
    clear_session_cookie();
    json_out(200, ['ok' => true]);
}

// ============================================================================
// Notifications & Direct Messages
// ============================================================================

if ($method === 'GET' && $path === '/api/notifications') {
    $u = require_auth();
    $me = strtolower($u['handle']);
    $ndb = read_notifications();
    $list = array_values(array_filter($ndb['notifications'], fn($n) => ($n['recipient'] ?? '') === $me));
    $list = array_slice($list, 0, 60);
    foreach ($list as &$n) {
        if (isset($n['title'])) $n['title'] = censor_text((string)$n['title']);
        if (isset($n['body'])) $n['body'] = censor_text((string)$n['body']);
    }
    unset($n);
    $unread = count(array_filter($list, fn($n) => empty($n['read'])));
    $modOpenReports = 0;
    if (is_mod_role($u['role'] ?? 'member')) {
        $mdb = read_moderation();
        foreach ($mdb['reports'] ?? [] as $r) {
            if (($r['status'] ?? '') === 'open') $modOpenReports++;
        }
    }
    json_out(200, ['notifications' => $list, 'unreadCount' => $unread, 'modOpenReports' => $modOpenReports]);
}

if ($method === 'POST' && $path === '/api/notifications/read') {
    $u = require_auth();
    $me = strtolower($u['handle']);
    $b = read_json_body();
    $id = is_string($b['id'] ?? null) ? $b['id'] : '';
    $ndb = read_notifications();
    $unread = 0;
    foreach ($ndb['notifications'] as &$n) {
        if (($n['recipient'] ?? '') !== $me) continue;
        if ($id === '' || ($n['id'] ?? '') === $id) $n['read'] = true;
        if (empty($n['read'])) $unread++;
    }
    unset($n);
    write_notifications($ndb);
    json_out(200, ['ok' => true, 'unreadCount' => $unread]);
}

if ($method === 'GET' && $path === '/api/dm/threads') {
    $u = require_auth();
    $me = strtolower($u['handle']);
    $mdb = read_messages();
    $pdb = read_profiles();
    $profByKey = [];
    foreach ($pdb['profiles'] as $p) {
        $profByKey[strtolower((string)($p['handle'] ?? ''))] = $p;
    }
    $threads = [];
    $totalUnread = 0;
    foreach ($mdb['messages'] as $m) {
        $fromKey = strtolower((string)($m['from'] ?? ''));
        $toKey = strtolower((string)($m['to'] ?? ''));
        if ($fromKey !== $me && $toKey !== $me) continue;
        $peerKey = $fromKey === $me ? $toKey : $fromKey;
        $peerRaw = $fromKey === $me ? $m['to'] : $m['from'];
        $isUnread = $toKey === $me && empty($m['read']);
        if ($isUnread) $totalUnread++;
        $prev = $threads[$peerKey] ?? null;
        if (!$prev || strtotime((string)$m['createdAt']) > strtotime((string)$prev['lastAt'])) {
            $p = $profByKey[$peerKey] ?? null;
            $threads[$peerKey] = [
                'handle' => $p ? $p['handle'] : $peerRaw,
                'displayName' => censor_text((string)($p ? ($p['displayName'] ?: $p['handle']) : $peerRaw)),
                'avatar' => $p['avatar'] ?? null,
                'lastMessage' => censor_text((string)($m['text'] ?? '')),
                'lastAt' => $m['createdAt'],
                'unreadCount' => ($prev['unreadCount'] ?? 0) + ($isUnread ? 1 : 0),
            ];
        } elseif ($isUnread) {
            $threads[$peerKey]['unreadCount']++;
        }
    }
    $list = array_values($threads);
    usort($list, fn($a, $b) => strtotime((string)$b['lastAt']) <=> strtotime((string)$a['lastAt']));
    json_out(200, ['threads' => $list, 'unreadCount' => $totalUnread]);
}

if ($method === 'GET' && preg_match('#^/api/dm/messages/([^/]+)$#', $path, $m)) {
    $u = require_auth();
    $me = strtolower($u['handle']);
    $peerHandle = sanitize_handle(urldecode($m[1]), '');
    $peerKey = strtolower($peerHandle);
    if ($peerKey === '') json_out(400, ['error' => 'Invalid handle.']);
    if ($peerKey === $me) json_out(400, ['error' => 'Cannot open a DM with yourself.']);

    $pdb = read_profiles();
    $db = read_db();
    $peerProf = null;
    foreach ($pdb['profiles'] as $p) {
        if (strtolower((string)($p['handle'] ?? '')) === $peerKey) { $peerProf = $p; break; }
    }
    $mdb = read_messages();
    $changed = false;
    $messages = [];
    foreach ($mdb['messages'] as &$msg) {
        $f = strtolower((string)($msg['from'] ?? ''));
        $t = strtolower((string)($msg['to'] ?? ''));
        if (($f === $me && $t === $peerKey) || ($f === $peerKey && $t === $me)) {
            if ($t === $me && empty($msg['read'])) {
                $msg['read'] = true;
                $changed = true;
            }
            $copy = $msg;
            $copy['text'] = censor_text((string)($copy['text'] ?? ''));
            $messages[] = $copy;
        }
    }
    unset($msg);
    if ($changed) write_messages($mdb);

    $ndb = read_notifications();
    $nChanged = false;
    foreach ($ndb['notifications'] as &$n) {
        if (($n['recipient'] ?? '') === $me && ($n['type'] ?? '') === 'dm' && strtolower((string)($n['actor'] ?? '')) === $peerKey && empty($n['read'])) {
            $n['read'] = true;
            $nChanged = true;
        }
    }
    unset($n);
    if ($nChanged) write_notifications($ndb);

    json_out(200, [
        'peer' => $peerProf
            ? build_profile_summary($peerProf, $pdb['profiles'], $db['projects'], $u['handle'])
            : ['handle' => $peerHandle, 'displayName' => $peerHandle, 'avatar' => null],
        'messages' => $messages,
    ]);
}

if ($method === 'POST' && preg_match('#^/api/dm/messages/([^/]+)$#', $path, $m)) {
    $u = require_auth();
    $meRaw = $u['handle'];
    $me = strtolower($meRaw);
    $peerHandle = sanitize_handle(urldecode($m[1]), '');
    $peerKey = strtolower($peerHandle);
    if ($peerKey === '') json_out(400, ['error' => 'Invalid handle.']);
    if ($peerKey === $me) json_out(400, ['error' => 'You cannot message yourself.']);

    $b = read_json_body();
    $text = sanitize_text($b['text'] ?? '', 1000);
    if ($text === '') json_out(400, ['error' => 'Message cannot be empty.']);

    $adb = read_accounts();
    $targetAcc = null;
    foreach ($adb['accounts'] as $a) {
        if (strtolower((string)$a['handle']) === $peerKey) { $targetAcc = $a; break; }
    }
    if (!$targetAcc) json_out(404, ['error' => "Producer @$peerHandle not found."]);
    if (!empty($targetAcc['suspended'])) json_out(403, ['error' => 'Cannot message a suspended account.']);

    $mdb = read_messages();
    $msg = [
        'id' => 'dm_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(3)),
        'from' => $meRaw,
        'to' => $targetAcc['handle'],
        'text' => $text,
        'read' => false,
        'createdAt' => iso_now(),
    ];
    $mdb['messages'][] = $msg;
    write_messages($mdb);

    add_notification($targetAcc['handle'], $meRaw, 'dm', "@$meRaw sent you a message", $text, '#/dm/' . rawurlencode($meRaw));
    json_out(201, ['message' => $msg]);
}

// ============================================================================
// Reporting & Moderation API Routes
// ============================================================================

if ($method === 'POST' && $path === '/api/reports') {
    $u = require_auth();
    $b = read_json_body();
    $targetType = strtolower(trim((string)($b['targetType'] ?? '')));
    if (!in_array($targetType, ['project', 'comment', 'profile'], true)) {
        json_out(400, ['error' => 'Invalid report target type.']);
    }
    $targetId = sanitize_text((string)($b['targetId'] ?? ''), 120);
    $projectId = sanitize_text((string)($b['projectId'] ?? ''), 120);
    $trackId = sanitize_text((string)($b['trackId'] ?? ''), 120);
    $reason = sanitize_text((string)($b['reason'] ?? 'other'), 60) ?: 'other';
    $details = sanitize_text((string)($b['details'] ?? ''), 600);
    $reporter = $u['handle'];

    $targetLabel = $targetId;
    $targetHandle = '';
    $link = '#/';
    $resolvedProjectId = $projectId;
    $resolvedTrackId = $trackId;

    $db = read_db();
    if ($targetType === 'project') {
        $pr = null;
        $lookupId = $targetId !== '' ? $targetId : $projectId;
        foreach ($db['projects'] ?? [] as $cand) {
            if (($cand['id'] ?? '') === $lookupId) { $pr = $cand; break; }
        }
        if (!$pr) json_out(404, ['error' => 'Project not found.']);
        $resolvedProjectId = (string)$pr['id'];
        $targetHandle = (string)($pr['owner'] ?? '');
        $targetLabel = ($pr['title'] ?? 'Project') . ' (@' . $targetHandle . ')';
        $link = '#/p/' . $pr['id'];
    } elseif ($targetType === 'comment') {
        $pr = null; $tr = null; $cm = null;
        foreach ($db['projects'] ?? [] as $cand) {
            if (($cand['id'] ?? '') === $projectId) { $pr = $cand; break; }
        }
        if ($pr) {
            foreach ($pr['tracks'] ?? [] as $candTr) {
                if (($candTr['id'] ?? '') === $trackId) { $tr = $candTr; break; }
            }
        }
        if ($tr) {
            foreach ($tr['comments'] ?? [] as $candCm) {
                if (($candCm['id'] ?? '') === $targetId) { $cm = $candCm; break; }
            }
        }
        if (!$pr || !$tr || !$cm) json_out(404, ['error' => 'Note not found.']);
        $resolvedProjectId = (string)$pr['id'];
        $resolvedTrackId = (string)$tr['id'];
        $targetHandle = (string)($cm['author'] ?? '');
        $targetLabel = 'Note by @' . $targetHandle . ': "' . substr((string)($cm['body'] ?? ''), 0, 80) . '"';
        $link = '#/p/' . $pr['id'];
    } elseif ($targetType === 'profile') {
        $handle = sanitize_handle($targetId !== '' ? $targetId : (string)($b['targetHandle'] ?? ''), '');
        if ($handle === '') json_out(400, ['error' => 'Invalid producer handle.']);
        $targetHandle = $handle;
        $targetLabel = '@' . $handle;
        $link = '#/u/' . rawurlencode($handle);
    }

    if ($targetHandle !== '' && strtolower($targetHandle) === strtolower($reporter)) {
        json_out(400, ['error' => 'You cannot report your own content.']);
    }

    $storedTargetId = $targetType === 'profile' ? $targetHandle : $targetId;
    $mdb = read_moderation();
    foreach ($mdb['reports'] ?? [] as $r) {
        if (($r['status'] ?? '') === 'open'
            && strtolower((string)($r['reporter'] ?? '')) === strtolower($reporter)
            && ($r['targetType'] ?? '') === $targetType
            && ($r['targetId'] ?? '') === $storedTargetId) {
            json_out(409, ['error' => 'You already have an open report for this item.']);
        }
    }

    $report = [
        'id' => 'rp_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(3)),
        'targetType' => $targetType,
        'targetId' => $storedTargetId,
        'projectId' => $resolvedProjectId,
        'trackId' => $resolvedTrackId,
        'targetHandle' => $targetHandle,
        'targetLabel' => $targetLabel,
        'link' => $link,
        'reason' => $reason,
        'details' => $details,
        'reporter' => $reporter,
        'status' => 'open',
        'resolutionNote' => '',
        'resolvedBy' => '',
        'resolvedAt' => null,
        'createdAt' => iso_now(),
    ];
    array_unshift($mdb['reports'], $report);
    if (count($mdb['reports']) > 500) $mdb['reports'] = array_slice($mdb['reports'], 0, 500);
    write_moderation($mdb);

    notify_moderators($reporter, 'report', "@$reporter reported $targetType: $targetLabel", $details ?: $reason, '#/mod');
    json_out(201, ['report' => $report]);
}

if ($method === 'POST' && $path === '/api/mod/claim') {
    $u = require_auth();
    $b = read_json_body();
    $code = is_string($b['code'] ?? null) ? trim($b['code']) : '';
    if ($code === '') json_out(400, ['error' => 'Enter a setup or moderator code.']);

    $adminSetupCode = get_effective_admin_setup_code();
    $mdb = read_moderation();
    $adb = read_accounts();
    $accIdx = null;
    foreach ($adb['accounts'] as $i => $a) {
        if (($a['id'] ?? '') === $u['id']) { $accIdx = $i; break; }
    }
    if ($accIdx === null) json_out(404, ['error' => 'Account not found.']);

    if ($adminSetupCode !== '' && hash_equals($adminSetupCode, $code)) {
        $nextRole = 'admin';
        $codePath = $DATA_DIR . '/admin_code.txt';
        if (trim((string)(getenv('EPHORIA_ADMIN_CODE') ?: '')) === '' && is_file($codePath)) {
            @unlink($codePath);
        }
    } elseif (!empty($mdb['modCode']) && hash_equals((string)$mdb['modCode'], $code)) {
        $nextRole = ($adb['accounts'][$accIdx]['role'] ?? 'member') === 'admin' ? 'admin' : 'moderator';
    } else {
        json_out(403, ['error' => 'Invalid setup or moderator code.']);
    }

    $adb['accounts'][$accIdx]['role'] = $nextRole;
    write_accounts($adb);
    append_audit_log($mdb, $adb['accounts'][$accIdx]['handle'], 'claim_role', '@' . $adb['accounts'][$accIdx]['handle'], "Claimed $nextRole access via code");
    write_moderation($mdb);
    json_out(200, ['ok' => true, 'user' => sanitize_account($adb['accounts'][$accIdx])]);
}

if ($method === 'GET' && $path === '/api/mod/overview') {
    $u = require_mod();
    $mdb = read_moderation();
    $db = read_db();
    $adb = read_accounts();
    $pdb = read_profiles();
    $profMap = [];
    foreach ($pdb['profiles'] ?? [] as $p) {
        $profMap[strtolower((string)($p['handle'] ?? ''))] = $p;
    }
    $featuredSet = array_flip($mdb['featuredProjectIds'] ?? []);

    $rawProjs = $db['projects'] ?? [];
    usort($rawProjs, fn($a, $b) => strtotime((string)($b['updatedAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['updatedAt'] ?? $a['createdAt'])));
    $projects = [];
    $recentComments = [];
    foreach ($rawProjs as $pr) {
        $cCount = 0;
        foreach ($pr['tracks'] ?? [] as $tr) {
            foreach ($tr['comments'] ?? [] as $cm) {
                $cCount++;
                $recentComments[] = [
                    'id' => $cm['id'] ?? '',
                    'projectId' => $pr['id'] ?? '',
                    'projectTitle' => censor_text((string)($pr['title'] ?? '')),
                    'trackId' => $tr['id'] ?? '',
                    'trackTitle' => censor_text((string)($tr['title'] ?? '')),
                    'author' => $cm['author'] ?? '',
                    'body' => censor_text((string)($cm['body'] ?? '')),
                    'createdAt' => $cm['createdAt'] ?? '',
                ];
            }
        }
        $projects[] = [
            'id' => $pr['id'] ?? '',
            'title' => censor_text((string)($pr['title'] ?? '')),
            'owner' => $pr['owner'] ?? '',
            'visibility' => $pr['visibility'] ?? 'private',
            'description' => substr(censor_text((string)($pr['description'] ?? '')), 0, 160),
            'cover' => $pr['cover'] ?? null,
            'trackCount' => count($pr['tracks'] ?? []),
            'commentCount' => $cCount,
            'featured' => isset($featuredSet[$pr['id'] ?? '']),
            'isPotd' => ($mdb['potdProjectId'] ?? null) === ($pr['id'] ?? ''),
            'createdAt' => $pr['createdAt'] ?? '',
            'updatedAt' => $pr['updatedAt'] ?? '',
        ];
    }
    usort($recentComments, fn($a, $b) => strtotime((string)$b['createdAt']) <=> strtotime((string)$a['createdAt']));
    $recentComments = array_slice($recentComments, 0, 80);

    $accounts = [];
    foreach ($adb['accounts'] ?? [] as $a) {
        $key = strtolower((string)($a['handle'] ?? ''));
        $prof = $profMap[$key] ?? null;
        $pCount = 0;
        foreach ($rawProjs as $pr) {
            if (strtolower((string)($pr['owner'] ?? '')) === $key) $pCount++;
        }
        $accounts[] = [
            'handle' => $a['handle'],
            'displayName' => censor_text((string)($prof['displayName'] ?? $a['handle'])),
            'role' => $a['role'] ?? 'member',
            'suspended' => !empty($a['suspended']),
            'suspendedReason' => !empty($a['suspended']) ? (string)($a['suspendedReason'] ?? '') : '',
            'projectCount' => $pCount,
            'createdAt' => $a['createdAt'] ?? '',
        ];
    }
    usort($accounts, static function ($a, $b) {
        $rank = ['admin' => 0, 'moderator' => 1, 'member' => 2];
        $ra = $rank[$a['role']] ?? 2;
        $rb = $rank[$b['role']] ?? 2;
        if ($ra !== $rb) return $ra <=> $rb;
        return strcasecmp((string)$a['handle'], (string)$b['handle']);
    });

    $removedSet = array_flip(array_map(static fn($w) => strtolower((string)$w), $mdb['removedDefaultWords'] ?? []));
    $defaultWords = array_map(static fn($w) => ['word' => $w, 'enabled' => !isset($removedSet[strtolower($w)])], DEFAULT_CENSOR_WORDS);

    $openCount = 0;
    foreach ($mdb['reports'] ?? [] as $r) {
        if (($r['status'] ?? '') === 'open') $openCount++;
    }

    $resp = [
        'openReportCount' => $openCount,
        'reports' => $mdb['reports'] ?? [],
        'projects' => $projects,
        'recentComments' => $recentComments,
        'accounts' => $accounts,
        'featuredIds' => $mdb['featuredProjectIds'] ?? [],
        'potdProjectId' => $mdb['potdProjectId'] ?? null,
        'wordFilter' => [
            'activeCount' => count(get_active_censor_words($mdb)),
            'customWords' => $mdb['customBlockedWords'] ?? [],
            'defaultWords' => $defaultWords,
        ],
        'auditLog' => array_slice($mdb['auditLog'] ?? [], 0, 100),
    ];
    if (is_admin_role($u['role'] ?? 'member')) {
        $resp['modCode'] = (string)($mdb['modCode'] ?? '');
    }
    json_out(200, $resp);
}

if ($method === 'PATCH' && preg_match('#^/api/mod/reports/([^/]+)$#', $path, $m)) {
    $u = require_mod();
    $rid = urldecode($m[1]);
    $b = read_json_body();
    $status = strtolower(trim((string)($b['status'] ?? '')));
    if (!in_array($status, ['open', 'resolved', 'dismissed'], true)) {
        json_out(400, ['error' => 'Invalid report status.']);
    }
    $mdb = read_moderation();
    $found = null;
    foreach ($mdb['reports'] as &$r) {
        if (($r['id'] ?? '') === $rid) {
            $r['status'] = $status;
            $r['resolutionNote'] = sanitize_text((string)($b['note'] ?? ''), 240);
            $r['resolvedBy'] = $status === 'open' ? '' : $u['handle'];
            $r['resolvedAt'] = $status === 'open' ? null : iso_now();
            $found = $r;
            break;
        }
    }
    unset($r);
    if (!$found) json_out(404, ['error' => 'Report not found.']);
    append_audit_log($mdb, $u['handle'], 'report_' . $status, (string)($found['targetLabel'] ?? $rid), $found['resolutionNote'] ?: "Marked report $status");
    write_moderation($mdb);
    json_out(200, ['report' => $found]);
}

if ($method === 'POST' && preg_match('#^/api/mod/projects/([^/]+)/action$#', $path, $m)) {
    $u = require_mod();
    $pid = urldecode($m[1]);
    $b = read_json_body();
    $action = strtolower(trim((string)($b['action'] ?? '')));
    $db = read_db();
    $idx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $idx = $i; break; }
    }
    if ($idx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$idx];
    $mdb = read_moderation();

    if ($action === 'feature') {
        if (($proj['visibility'] ?? 'private') !== 'public') {
            json_out(400, ['error' => 'Only public projects can be featured on feeds.']);
        }
        if (!in_array($pid, $mdb['featuredProjectIds'], true)) {
            array_unshift($mdb['featuredProjectIds'], $pid);
        }
        append_audit_log($mdb, $u['handle'], 'feature_project', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', 'Added to Featured feed shelf');
        write_moderation($mdb);
        add_notification((string)$proj['owner'], $u['handle'], 'featured', 'Your project "' . ($proj['title'] ?? 'project') . '" is now Featured', '', '#/p/' . $pid);
        json_out(200, ['ok' => true, 'featured' => true, 'featuredIds' => $mdb['featuredProjectIds']]);
    }

    if ($action === 'unfeature') {
        $mdb['featuredProjectIds'] = array_values(array_filter($mdb['featuredProjectIds'], static fn($fid) => $fid !== $pid));
        append_audit_log($mdb, $u['handle'], 'unfeature_project', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', 'Removed from Featured feed shelf');
        write_moderation($mdb);
        json_out(200, ['ok' => true, 'featured' => false, 'featuredIds' => $mdb['featuredProjectIds']]);
    }

    if ($action === 'set_potd') {
        if (($proj['visibility'] ?? 'private') !== 'public') {
            json_out(400, ['error' => 'Only public projects can be set as Project of the Day.']);
        }
        $mdb['potdProjectId'] = $pid;
        append_audit_log($mdb, $u['handle'], 'set_potd', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', 'Pinned as Project of the Day');
        write_moderation($mdb);
        add_notification((string)$proj['owner'], $u['handle'], 'featured', '"' . ($proj['title'] ?? 'project') . '" was picked as Project of the Day', '', '#/p/' . $pid);
        json_out(200, ['ok' => true, 'potdProjectId' => $pid]);
    }

    if ($action === 'clear_potd') {
        $mdb['potdProjectId'] = null;
        append_audit_log($mdb, $u['handle'], 'clear_potd', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', 'Reverted Project of the Day to automatic pick');
        write_moderation($mdb);
        json_out(200, ['ok' => true, 'potdProjectId' => null]);
    }

    if ($action === 'set_visibility') {
        $vis = strtolower(trim((string)($b['visibility'] ?? '')));
        if (!in_array($vis, VALID_VISIBILITY, true)) json_out(400, ['error' => 'Invalid visibility.']);
        $proj['visibility'] = $vis;
        $proj['updatedAt'] = iso_now();
        write_db($db);
        if ($vis !== 'public') {
            $mdb['featuredProjectIds'] = array_values(array_filter($mdb['featuredProjectIds'], static fn($fid) => $fid !== $pid));
            if (($mdb['potdProjectId'] ?? null) === $pid) $mdb['potdProjectId'] = null;
        }
        append_audit_log($mdb, $u['handle'], 'set_visibility', ($proj['title'] ?? '') . ' (@' . ($proj['owner'] ?? '') . ')', "Changed visibility to $vis");
        write_moderation($mdb);
        json_out(200, ['ok' => true, 'visibility' => $vis]);
    }

    if ($action === 'delete') {
        $owner = (string)($proj['owner'] ?? '');
        $title = (string)($proj['title'] ?? '');
        array_splice($db['projects'], $idx, 1);
        write_db($db);
        $mdb['featuredProjectIds'] = array_values(array_filter($mdb['featuredProjectIds'], static fn($fid) => $fid !== $pid));
        if (($mdb['potdProjectId'] ?? null) === $pid) $mdb['potdProjectId'] = null;
        append_audit_log($mdb, $u['handle'], 'delete_project', "$title (@$owner)", sanitize_text((string)($b['reason'] ?? 'Removed by moderator'), 180));
        write_moderation($mdb);
        add_notification($owner, $u['handle'], 'moderation', "A moderator removed \"$title\"", '', '#/');
        json_out(200, ['ok' => true]);
    }

    json_out(400, ['error' => 'Unknown moderation action.']);
}

if ($method === 'DELETE' && $path === '/api/mod/comments') {
    $u = require_mod();
    $b = read_json_body();
    $pid = (string)($b['projectId'] ?? '');
    $tid = (string)($b['trackId'] ?? '');
    $cid = (string)($b['commentId'] ?? '');
    $db = read_db();
    $pIdx = null; $tIdx = null;
    foreach ($db['projects'] as $i => $pr) {
        if (($pr['id'] ?? '') === $pid) { $pIdx = $i; break; }
    }
    if ($pIdx === null) json_out(404, ['error' => 'Project not found.']);
    $proj = &$db['projects'][$pIdx];
    foreach ($proj['tracks'] ?? [] as $j => $tr) {
        if (($tr['id'] ?? '') === $tid) { $tIdx = $j; break; }
    }
    if ($tIdx === null) json_out(404, ['error' => 'Track not found.']);
    $comments = &$proj['tracks'][$tIdx]['comments'];
    $targetCm = null;
    foreach ($comments ?? [] as $cm) {
        if (($cm['id'] ?? '') === $cid) { $targetCm = $cm; break; }
    }
    if (!$targetCm) json_out(404, ['error' => 'Note not found.']);
    $comments = array_values(array_filter($comments, static fn($cm) => ($cm['id'] ?? '') !== $cid && ($cm['parentId'] ?? '') !== $cid));
    write_db($db);

    $mdb = read_moderation();
    append_audit_log($mdb, $u['handle'], 'delete_comment', '@' . ($targetCm['author'] ?? '') . ' on ' . ($proj['title'] ?? ''), substr((string)($targetCm['body'] ?? ''), 0, 120));
    write_moderation($mdb);
    json_out(200, ['ok' => true]);
}

if ($method === 'POST' && preg_match('#^/api/mod/users/([^/]+)/suspend$#', $path, $m)) {
    $u = require_mod();
    $targetHandle = sanitize_handle(urldecode($m[1]), '');
    $targetKey = strtolower($targetHandle);
    if ($targetKey === '') json_out(400, ['error' => 'Invalid handle.']);
    if ($targetKey === strtolower($u['handle'])) json_out(400, ['error' => 'You cannot suspend your own account.']);

    $adb = read_accounts();
    $accIdx = null;
    foreach ($adb['accounts'] as $i => $a) {
        if (strtolower((string)$a['handle']) === $targetKey) { $accIdx = $i; break; }
    }
    if ($accIdx === null) json_out(404, ['error' => 'Account not found.']);
    if (($adb['accounts'][$accIdx]['role'] ?? 'member') === 'admin') {
        json_out(400, ['error' => 'Demote this admin before suspending.']);
    }

    $b = read_json_body();
    $suspend = ($b['suspended'] ?? true) !== false;
    $reason = sanitize_text((string)($b['reason'] ?? ''), 200);
    $adb['accounts'][$accIdx]['suspended'] = $suspend;
    $adb['accounts'][$accIdx]['suspendedReason'] = $suspend ? $reason : '';
    $adb['accounts'][$accIdx]['suspendedAt'] = $suspend ? iso_now() : null;
    $adb['accounts'][$accIdx]['suspendedBy'] = $suspend ? $u['handle'] : '';
    write_accounts($adb);

    if ($suspend) revoke_all_user_sessions((string)$adb['accounts'][$accIdx]['id']);

    $mdb = read_moderation();
    append_audit_log($mdb, $u['handle'], $suspend ? 'suspend_user' : 'unsuspend_user', '@' . $adb['accounts'][$accIdx]['handle'], $suspend ? ($reason ?: 'Account suspended') : 'Suspension lifted');
    write_moderation($mdb);
    json_out(200, ['ok' => true, 'suspended' => $suspend, 'suspendedReason' => $adb['accounts'][$accIdx]['suspendedReason']]);
}

if ($method === 'POST' && preg_match('#^/api/mod/users/([^/]+)/role$#', $path, $m)) {
    $u = require_admin();
    $targetHandle = sanitize_handle(urldecode($m[1]), '');
    $targetKey = strtolower($targetHandle);
    $b = read_json_body();
    $role = strtolower(trim((string)($b['role'] ?? '')));
    if (!in_array($role, ['member', 'moderator', 'admin'], true)) {
        json_out(400, ['error' => 'Invalid role.']);
    }
    $adb = read_accounts();
    $accIdx = null;
    $adminCount = 0;
    foreach ($adb['accounts'] as $i => $a) {
        if (($a['role'] ?? 'member') === 'admin') $adminCount++;
        if (strtolower((string)$a['handle']) === $targetKey) $accIdx = $i;
    }
    if ($accIdx === null) json_out(404, ['error' => 'Account not found.']);
    $prevRole = $adb['accounts'][$accIdx]['role'] ?? 'member';
    if ($prevRole === 'admin' && $role !== 'admin' && $adminCount <= 1) {
        json_out(400, ['error' => 'At least one admin account must remain.']);
    }

    $adb['accounts'][$accIdx]['role'] = $role;
    write_accounts($adb);

    $mdb = read_moderation();
    append_audit_log($mdb, $u['handle'], 'change_role', '@' . $adb['accounts'][$accIdx]['handle'], "$prevRole -> $role");
    write_moderation($mdb);
    if ($role !== 'member' && strtolower((string)$adb['accounts'][$accIdx]['handle']) !== strtolower($u['handle'])) {
        add_notification((string)$adb['accounts'][$accIdx]['handle'], $u['handle'], 'moderation', "@{$u['handle']} granted you $role access", '', '#/mod');
    }
    json_out(200, ['ok' => true, 'handle' => $adb['accounts'][$accIdx]['handle'], 'role' => $role]);
}

if ($method === 'POST' && $path === '/api/mod/words') {
    $u = require_mod();
    $b = read_json_body();
    $action = strtolower(trim((string)($b['action'] ?? '')));
    $word = preg_replace('/\s+/', ' ', strtolower(trim((string)($b['word'] ?? ''))));
    if (strlen($word) < 2 || strlen($word) > 40) {
        json_out(400, ['error' => 'Word must be 2–40 characters.']);
    }
    $mdb = read_moderation();
    $isDefault = in_array($word, DEFAULT_CENSOR_WORDS, true);

    if ($action === 'add') {
        if ($isDefault) {
            $mdb['removedDefaultWords'] = array_values(array_filter($mdb['removedDefaultWords'], static fn($w) => strtolower((string)$w) !== $word));
        } elseif (!in_array($word, array_map('strtolower', $mdb['customBlockedWords']), true)) {
            $mdb['customBlockedWords'][] = $word;
        }
    } elseif ($action === 'remove') {
        $mdb['customBlockedWords'] = array_values(array_filter($mdb['customBlockedWords'], static fn($w) => strtolower((string)$w) !== $word));
        if ($isDefault && !in_array($word, array_map('strtolower', $mdb['removedDefaultWords']), true)) {
            $mdb['removedDefaultWords'][] = $word;
        }
    } elseif ($action === 'restore_default') {
        $mdb['removedDefaultWords'] = array_values(array_filter($mdb['removedDefaultWords'], static fn($w) => strtolower((string)$w) !== $word));
    } else {
        json_out(400, ['error' => 'Invalid word action.']);
    }

    append_audit_log($mdb, $u['handle'], 'word_' . $action, $word, "$action \"$word\" in word filter");
    write_moderation($mdb);
    $removedSet = array_flip(array_map(static fn($w) => strtolower((string)$w), $mdb['removedDefaultWords'] ?? []));
    json_out(200, [
        'ok' => true,
        'wordFilter' => [
            'activeCount' => count(get_active_censor_words($mdb)),
            'customWords' => $mdb['customBlockedWords'],
            'defaultWords' => array_map(static fn($w) => ['word' => $w, 'enabled' => !isset($removedSet[$w])], DEFAULT_CENSOR_WORDS),
        ],
    ]);
}

if ($method === 'POST' && $path === '/api/mod/code') {
    $u = require_admin();
    $b = read_json_body();
    $modCode = is_string($b['modCode'] ?? null) ? substr(trim($b['modCode']), 0, 64) : '';
    $mdb = read_moderation();
    $mdb['modCode'] = $modCode;
    append_audit_log($mdb, $u['handle'], 'update_mod_code', 'Moderator invite code', $modCode !== '' ? 'Updated moderator invite code' : 'Cleared moderator invite code');
    write_moderation($mdb);
    json_out(200, ['ok' => true, 'modCode' => $modCode]);
}

json_out(404, ['error' => 'Not found']);
