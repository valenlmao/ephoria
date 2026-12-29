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

function sanitize_text($val, int $maxLen = 4000): string {
    if (!is_string($val)) return '';
    $trimmed = trim($val);
    return function_exists('mb_substr')
        ? mb_substr($trimmed, 0, $maxLen, 'UTF-8')
        : substr($trimmed, 0, $maxLen);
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
    $day = 86400;
    $demoHash = password_hash('ephoria-local', PASSWORD_DEFAULT);
    $reserved = fn() => password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT);
    return [
        'accounts' => [
            ['id' => 'ac_nina', 'handle' => 'nina.wav', 'email' => 'nina.wav@ephoria.local', 'passwordHash' => $reserved(), 'role' => 'member', 'createdAt' => iso_now(-42 * $day)],
            ['id' => 'ac_kaito', 'handle' => 'kaito', 'email' => 'kaito@ephoria.local', 'passwordHash' => $reserved(), 'role' => 'member', 'createdAt' => iso_now(-38 * $day)],
            ['id' => 'ac_ravi', 'handle' => 'ravi', 'email' => 'ravi@ephoria.local', 'passwordHash' => $reserved(), 'role' => 'member', 'createdAt' => iso_now(-24 * $day)],
            ['id' => 'ac_sora', 'handle' => 'sora', 'email' => 'sora@ephoria.local', 'passwordHash' => $reserved(), 'role' => 'member', 'createdAt' => iso_now(-19 * $day)],
            ['id' => 'ac_you', 'handle' => 'you', 'email' => 'you@ephoria.local', 'passwordHash' => $demoHash, 'role' => 'member', 'createdAt' => iso_now(-1 * $day)],
        ],
    ];
}

function get_seed_profiles(): array {
    $day = 86400;
    return [
        'profiles' => [
            [
                'handle' => 'nina.wav',
                'displayName' => 'Nina',
                'bio' => 'Late-night tape loops, Rhodes sketches, and dusty breakbeats. Sharing rough mixes and 24-bit stem folders.',
                'gear' => 'Ableton Live 12 · Roland SP-404MKII · Fender Rhodes',
                'location' => 'Berlin',
                'avatar' => null,
                'featuredProjectId' => 'pr_rainy_tape',
                'links' => [
                    ['label' => 'Bandcamp', 'url' => 'https://bandcamp.com', 'platform' => 'Bandcamp'],
                    ['label' => 'SoundCloud', 'url' => 'https://soundcloud.com', 'platform' => 'SoundCloud'],
                ],
                'followers' => ['kaito', 'ravi'],
                'joinedAt' => iso_now(-42 * $day),
            ],
            [
                'handle' => 'kaito',
                'displayName' => 'Kaito Mori',
                'bio' => 'Analog percussion, hardware basslines, and minimalist club tools.',
                'gear' => 'Elektron Digitakt · Prophet-6 · Logic Pro',
                'location' => 'Tokyo',
                'avatar' => null,
                'featuredProjectId' => 'pr_analog_drums',
                'links' => [
                    ['label' => 'GitHub', 'url' => 'https://github.com', 'platform' => 'GitHub'],
                ],
                'followers' => ['nina.wav', 'you'],
                'joinedAt' => iso_now(-38 * $day),
            ],
            [
                'handle' => 'ravi',
                'displayName' => 'Ravi S.',
                'bio' => 'Sound designer & Max for Live tinkerer. Building granular utilities and sub-bass patches.',
                'gear' => 'Ableton + Max/MSP · Moog Minitaur',
                'location' => 'London',
                'avatar' => null,
                'featuredProjectId' => null,
                'links' => [],
                'followers' => ['nina.wav'],
                'joinedAt' => iso_now(-24 * $day),
            ],
            [
                'handle' => 'sora',
                'displayName' => 'Sora',
                'bio' => 'Ambient field recordings and cassette textures.',
                'gear' => 'Tascam Portastudio · Bitwig Studio',
                'location' => 'Seoul',
                'avatar' => null,
                'featuredProjectId' => null,
                'links' => [],
                'followers' => [],
                'joinedAt' => iso_now(-19 * $day),
            ],
            [
                'handle' => 'you',
                'displayName' => 'you',
                'bio' => 'Sketching demos, testing mixes, and organizing stems.',
                'gear' => '',
                'location' => '',
                'avatar' => null,
                'featuredProjectId' => 'pr_untitled_you',
                'links' => [],
                'followers' => [],
                'joinedAt' => iso_now(-1 * $day),
            ],
        ],
    ];
}

function get_seed_projects(): array {
    $hr = 3600;
    return [
        'projects' => [
            [
                'id' => 'pr_rainy_tape',
                'title' => 'Rainy Afternoon Tape',
                'artist' => 'nina.wav',
                'owner' => 'nina.wav',
                'description' => 'Unmastered demo folder. Compare v1 rough vs v2 tape bus and drop timestamped notes on the mix.',
                'visibility' => 'public',
                'shareKey' => 'ra81tp02',
                'allowDownload' => true,
                'cover' => [
                    'filename' => 'seed-cover-demo.png',
                    'originalName' => 'rainy-tape-cover.png',
                    'url' => '/uploads/seed-cover-demo.png',
                    'size' => 11430,
                ],
                'links' => [
                    ['label' => '24-bit WAV Stems (Google Drive)', 'url' => 'https://drive.google.com', 'platform' => 'Google Drive'],
                ],
                'tracks' => [
                    [
                        'id' => 'tr_rainy_01',
                        'title' => 'Rainy Afternoon (88 BPM)',
                        'bpm' => '88',
                        'key' => 'F min',
                        'notes' => "Rhodes chords through SP-404 vinyl sim.\nFeedback welcome on kick/sub balance around 0:04.",
                        'activeVersionId' => 'v_rainy_2',
                        'versions' => [
                            [
                                'id' => 'v_rainy_1',
                                'label' => 'v1 · Rough bounce',
                                'filename' => 'seed-rainy-demo.mp3',
                                'originalName' => 'rainy-v1-rough.mp3',
                                'url' => '/uploads/seed-rainy-demo.mp3',
                                'size' => 124551,
                                'duration' => 7.7,
                                'peaks' => generate_peaks('rainy-v1-rough'),
                                'createdAt' => iso_now(-36 * $hr),
                            ],
                            [
                                'id' => 'v_rainy_2',
                                'label' => 'v2 · Tape bus +2dB',
                                'filename' => 'seed-rainy-demo.mp3',
                                'originalName' => 'rainy-v2-tape.mp3',
                                'url' => '/uploads/seed-rainy-demo.mp3',
                                'size' => 124551,
                                'duration' => 7.7,
                                'peaks' => generate_peaks('rainy-v2-tape'),
                                'createdAt' => iso_now(-18 * $hr),
                            ],
                        ],
                        'comments' => [
                            [
                                'id' => 'cm_1',
                                'author' => 'kaito',
                                'timeSec' => 2.4,
                                'text' => 'Chord Voicing sits really nicely here — maybe pull snare -1.5dB on v3?',
                                'createdAt' => iso_now(-14 * $hr),
                            ],
                            [
                                'id' => 'cm_2',
                                'author' => 'ravi',
                                'timeSec' => 5.1,
                                'text' => 'Tape saturation tail sounds great.',
                                'createdAt' => iso_now(-9 * $hr),
                            ],
                        ],
                    ],
                    [
                        'id' => 'tr_tape_keys',
                        'title' => 'Tape Keys Sketch',
                        'bpm' => '84',
                        'key' => 'C min',
                        'notes' => 'Single-take upright piano + cassette hiss.',
                        'activeVersionId' => 'v_keys_1',
                        'versions' => [
                            [
                                'id' => 'v_keys_1',
                                'label' => 'v1 · Cassette bounce',
                                'filename' => 'seed-tape-keys.mp3',
                                'originalName' => 'tape-keys-v1.mp3',
                                'url' => '/uploads/seed-tape-keys.mp3',
                                'size' => 124551,
                                'duration' => 7.7,
                                'peaks' => generate_peaks('tape-keys-v1'),
                                'createdAt' => iso_now(-28 * $hr),
                            ],
                        ],
                        'comments' => [],
                    ],
                ],
                'createdAt' => iso_now(-40 * $hr),
                'updatedAt' => iso_now(-9 * $hr),
            ],
            [
                'id' => 'pr_analog_drums',
                'title' => 'Analog Drums Vol. 1 — Previews',
                'artist' => 'kaito',
                'owner' => 'kaito',
                'description' => 'Lossless WAV pack linked below; .mp3 previews here for quick auditioning.',
                'visibility' => 'public',
                'shareKey' => 'ad01pr99',
                'allowDownload' => true,
                'cover' => [
                    'filename' => 'seed-cover-drums.png',
                    'originalName' => 'analog-drums-cover.png',
                    'url' => '/uploads/seed-cover-drums.png',
                    'size' => 11112,
                ],
                'links' => [
                    ['label' => 'Full 24-bit WAV Pack (Dropbox)', 'url' => 'https://dropbox.com', 'platform' => 'Dropbox'],
                ],
                'tracks' => [
                    [
                        'id' => 'tr_drums_01',
                        'title' => 'Tape Kit Loop (92 BPM)',
                        'bpm' => '92',
                        'key' => '—',
                        'notes' => 'Dry + compressed bus.',
                        'activeVersionId' => 'v_drums_1',
                        'versions' => [
                            [
                                'id' => 'v_drums_1',
                                'label' => 'v1 · Preview',
                                'filename' => 'seed-analog-drums.mp3',
                                'originalName' => 'tape-kit-92bpm.mp3',
                                'url' => '/uploads/seed-analog-drums.mp3',
                                'size' => 124551,
                                'duration' => 7.7,
                                'peaks' => generate_peaks('tape-kit-92bpm'),
                                'createdAt' => iso_now(-19 * $hr),
                            ],
                        ],
                        'comments' => [],
                    ],
                    [
                        'id' => 'tr_sub_01',
                        'title' => 'Subline Bass Test (124 BPM)',
                        'bpm' => '124',
                        'key' => 'G min',
                        'notes' => 'Mono sub check for club system.',
                        'activeVersionId' => 'v_sub_1',
                        'versions' => [
                            [
                                'id' => 'v_sub_1',
                                'label' => 'v1 · Mono sub',
                                'filename' => 'seed-sub-pulse.mp3',
                                'originalName' => 'subline-bass-test.mp3',
                                'url' => '/uploads/seed-sub-pulse.mp3',
                                'size' => 124551,
                                'duration' => 7.7,
                                'peaks' => generate_peaks('subline-bass-test-124'),
                                'createdAt' => iso_now(-12 * $hr),
                            ],
                        ],
                        'comments' => [],
                    ],
                ],
                'createdAt' => iso_now(-20 * $hr),
                'updatedAt' => iso_now(-10 * $hr),
            ],
            [
                'id' => 'pr_untitled_you',
                'title' => 'untitled sketch',
                'artist' => 'you',
                'owner' => 'you',
                'description' => 'Private listening folder — upload .mp3 demos, compare versions, or switch visibility to share a link.',
                'visibility' => 'private',
                'shareKey' => 'un01ac77',
                'allowDownload' => true,
                'cover' => null,
                'links' => [],
                'tracks' => [],
                'createdAt' => iso_now(-5 * $hr),
                'updatedAt' => iso_now(-5 * $hr),
            ],
        ],
    ];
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

function sanitize_account(?array $acc): ?array {
    if (!$acc) return null;
    return [
        'id' => $acc['id'],
        'handle' => $acc['handle'],
        'email' => $acc['email'],
        'role' => $acc['role'] ?? 'member',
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

function summarize_project(array $project): array {
    $project['trackCount'] = count($project['tracks'] ?? []);
    $project['totalDuration'] = total_duration($project);
    return $project;
}

function can_view_project(array $project, string $user, string $key): bool {
    $u = strtolower(trim($user));
    if (($project['visibility'] ?? 'private') === 'public') return true;
    if ($u !== '' && strtolower((string)($project['owner'] ?? '')) === $u) return true;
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
    $followersList = array_map('strtolower', $profile['followers'] ?? []);
    return [
        'handle' => $profile['handle'],
        'displayName' => $profile['displayName'] ?: $profile['handle'],
        'bio' => $profile['bio'] ?? '',
        'gear' => $profile['gear'] ?? '',
        'location' => $profile['location'] ?? '',
        'avatar' => $profile['avatar'] ?? null,
        'featuredProjectId' => $profile['featuredProjectId'] ?? null,
        'featuredProject' => $featured,
        'links' => $profile['links'] ?? [],
        'followerCount' => count($followersList),
        'followingCount' => count($following),
        'following' => $following,
        'isFollowing' => $viewer !== '' && in_array($viewer, $followersList, true),
        'publicProjectCount' => count($publicProjects),
        'totalProjectCount' => $viewer === $key ? count($allOwned) : count($publicProjects),
        'joinedAt' => $profile['joinedAt'] ?? null,
    ];
}

// ============================================================================
// Routing
// ============================================================================

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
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

    $allCount = 0; $followingCount = 0; $mineCount = 0; $publicCount = 0;
    $list = [];
    foreach ($db['projects'] as $p) {
        $owner = strtolower((string)($p['owner'] ?? ''));
        $isPub = ($p['visibility'] ?? '') === 'public';
        $isMine = $user !== '' && $owner === $user;
        $isFol = $user !== '' && $isPub && isset($followed[$owner]);
        if ($isPub || $isMine) $allCount++;
        if ($isFol) $followingCount++;
        if ($isMine) $mineCount++;
        if ($isPub) $publicCount++;

        if ($view === 'mine' && $isMine) $list[] = $p;
        elseif ($view === 'following' && $isFol) $list[] = $p;
        elseif ($view === 'public' && $isPub) $list[] = $p;
        elseif ($view !== 'mine' && $view !== 'following' && $view !== 'public' && ($isPub || $isMine)) $list[] = $p;
    }

    usort($list, fn($a, $b) => strtotime((string)($b['updatedAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['updatedAt'] ?? $a['createdAt'])));
    json_out(200, [
        'projects' => array_map('summarize_project', $list),
        'counts' => [
            'all' => $allCount,
            'following' => $followingCount,
            'mine' => $mineCount,
            'public' => $publicCount,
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
    $cover = resolve_uploaded_media($b['cover'] ?? null, IMAGE_EXTENSIONS);

    $nowIso = iso_now();
    $project = [
        'id' => 'pr_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'title' => $title,
        'artist' => $artist,
        'owner' => $owner,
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
        if (!can_view_project($db['projects'][$idx], (string)($AUTH_USER['handle'] ?? ''), $key)) {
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
        json_out(200, ['project' => summarize_project($proj)]);
    }

    if ($method === 'DELETE') {
        $u = require_auth();
        if (strtolower((string)$db['projects'][$idx]['owner']) !== strtolower($u['handle'])) {
            json_out(403, ['error' => 'Only the project owner can delete this project.']);
        }
        array_splice($db['projects'], $idx, 1);
        write_db($db);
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
    $peaks = isset($b['audio']['peaks']) && is_array($b['audio']['peaks']) && count($b['audio']['peaks']) >= 16
        ? $b['audio']['peaks'] : generate_peaks($fn);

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
    $peaks = isset($b['audio']['peaks']) && is_array($b['audio']['peaks']) && count($b['audio']['peaks']) >= 16
        ? $b['audio']['peaks'] : generate_peaks($fn . $nextNum);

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
    $text = sanitize_text($b['text'] ?? '', 600);
    if ($text === '') json_out(400, ['error' => 'Comment cannot be empty.']);
    $timeSec = isset($b['timeSec']) && is_numeric($b['timeSec']) ? max(0.0, round((float)$b['timeSec'], 1)) : 0.0;
    $comment = [
        'id' => 'cm_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(2)),
        'author' => $u['handle'],
        'timeSec' => $timeSec,
        'text' => $text,
        'createdAt' => iso_now(),
    ];
    $proj['tracks'][$tIdx]['comments'][] = $comment;
    usort($proj['tracks'][$tIdx]['comments'], fn($a, $c) => ($a['timeSec'] <=> $c['timeSec']));
    $proj['updatedAt'] = iso_now();
    write_db($db);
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
    $actor = strtolower($u['handle']);
    if (strtolower((string)$comments[$cIdx]['author']) !== $actor && strtolower((string)$proj['owner']) !== $actor) {
        json_out(403, ['error' => 'Only the comment author or project owner can delete this note.']);
    }
    array_splice($comments, $cIdx, 1);
    write_db($db);
    json_out(200, ['project' => summarize_project($proj)]);
}

// Profiles list
if ($method === 'GET' && $path === '/api/profiles') {
    $pdb = read_profiles();
    $db = read_db();
    $viewer = (string)($AUTH_USER['handle'] ?? '');
    $q = strtolower(trim((string)($_GET['q'] ?? '')));
    $list = array_map(fn($p) => build_profile_summary($p, $pdb['profiles'], $db['projects'], $viewer), $pdb['profiles']);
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
        $projects = array_values(array_filter(
            $db['projects'],
            fn($pr) => strtolower((string)$pr['owner']) === $targetKey && (($pr['visibility'] ?? '') === 'public' || $viewerKey === $targetKey)
        ));
        usort($projects, fn($a, $b) => strtotime((string)($b['updatedAt'] ?? $b['createdAt'])) <=> strtotime((string)($a['updatedAt'] ?? $a['createdAt'])));
        $followingProfiles = [];
        foreach ($pdb['profiles'] as $p) {
            if (in_array($targetKey, array_map('strtolower', $p['followers'] ?? []), true)) {
                $followingProfiles[] = build_profile_summary($p, $pdb['profiles'], $db['projects'], $viewer);
            }
        }
        json_out(200, [
            'profile' => build_profile_summary($found, $pdb['profiles'], $db['projects'], $viewer),
            'projects' => array_map('summarize_project', $projects),
            'followingProfiles' => $followingProfiles,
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
    if (!$AUTH_USER) json_out(200, ['user' => null, 'profile' => null]);
    $pdb = read_profiles();
    $db = read_db();
    $p = &ensure_profile($pdb, $AUTH_USER['handle']);
    json_out(200, [
        'user' => $AUTH_USER,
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
    $pdb = read_profiles();
    $profile = &ensure_profile($pdb, $account['handle']);
    write_profiles($pdb);
    $db = read_db();
    create_session($account);
    json_out(200, [
        'user' => sanitize_account($account),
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
    $changedPw = false;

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
    if ($changedPw) {
        revoke_all_user_sessions($account['id']);
        create_session($account);
    }
    json_out(200, ['user' => sanitize_account($account)]);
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

json_out(404, ['error' => 'Not found']);
