<?php
declare(strict_types=1);

$html = @file_get_contents(__DIR__ . '/index.html');
if ($html === false) {
    http_response_code(500);
    echo 'Missing index.html';
    exit;
}

function eph_esc(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function eph_abs_url(string $url): string {
    $url = trim($url);
    if ($url === '') return '';
    if (preg_match('#^https?://#i', $url)) return $url;
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $path = str_starts_with($url, '/') ? $url : '/' . $url;
    return $scheme . '://' . $host . $path;
}

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$key = (string)($_GET['key'] ?? '');

$title = 'ephoria · Projects';
$desc = 'Share .mp3 mix versions, tracklists, and timestamped notes for works in progress.';
$image = '';
$card = 'summary';
$ogUrl = eph_abs_url($uriPath . ($key !== '' ? '?key=' . rawurlencode($key) : ''));

if (preg_match('#^/p/([a-zA-Z0-9_-]+)/?$#', $uriPath, $m)) {
    $pid = $m[1];
    $raw = @file_get_contents(__DIR__ . '/data/projects.json');
    $db = $raw ? json_decode($raw, true) : null;
    $projects = is_array($db['projects'] ?? null) ? $db['projects'] : [];
    $found = null;
    foreach ($projects as $p) {
        if (($p['id'] ?? '') === $pid) {
            $found = $p;
            break;
        }
    }
    if ($found) {
        $vis = (string)($found['visibility'] ?? 'private');
        $shareKey = (string)($found['shareKey'] ?? '');
        $canView = ($vis === 'public') || ($vis === 'unlisted' && $shareKey !== '' && $key !== '' && hash_equals($shareKey, $key));
        if ($canView) {
            $pTitle = trim((string)($found['title'] ?? 'Untitled'));
            $artist = trim((string)($found['artist'] ?? $found['owner'] ?? ''));
            $title = $artist !== '' ? "{$pTitle} by {$artist} · ephoria" : "{$pTitle} · ephoria";

            $tracks = is_array($found['tracks'] ?? null) ? $found['tracks'] : [];
            $count = count($tracks);
            $parts = [$count === 1 ? '1 track' : "{$count} tracks"];
            $bpm = trim((string)($found['bpm'] ?? ''));
            if ($bpm !== '') $parts[] = "{$bpm} BPM";
            $genre = trim((string)($found['genre'] ?? ''));
            if ($genre !== '') $parts[] = $genre;
            $notes = trim((string)($found['notes'] ?? ''));
            $desc = $notes !== ''
                ? mb_substr(preg_replace('/\s+/', ' ', $notes), 0, 160)
                : implode(' · ', $parts) . '. Listen to mix versions and timestamped notes.';

            $coverUrl = (string)($found['cover']['url'] ?? '');
            if ($coverUrl !== '') {
                $image = eph_abs_url($coverUrl);
                $card = 'summary_large_image';
            }
        } else {
            $title = 'Private project · ephoria';
            $desc = 'This project requires an invite or share link.';
        }
    }
} elseif (preg_match('#^/u/([^/]+)/?$#', $uriPath, $m)) {
    $handle = rawurldecode($m[1]);
    $raw = @file_get_contents(__DIR__ . '/data/profiles.json');
    $db = $raw ? json_decode($raw, true) : null;
    $profiles = is_array($db['profiles'] ?? null) ? $db['profiles'] : [];
    foreach ($profiles as $pr) {
        if (strcasecmp((string)($pr['handle'] ?? ''), $handle) === 0) {
            $h = (string)($pr['handle'] ?? $handle);
            $title = "@{$h} · ephoria";
            $bio = trim((string)($pr['bio'] ?? ''));
            $desc = $bio !== ''
                ? mb_substr(preg_replace('/\s+/', ' ', $bio), 0, 160)
                : "Listen to projects and mix versions from @{$h} on ephoria.";
            $av = (string)($pr['avatar']['url'] ?? '');
            if ($av !== '') {
                $image = eph_abs_url($av);
            }
            break;
        }
    }
}

$replacements = [
    '/<title>.*?<\/title>/is' => '<title>' . eph_esc($title) . '</title>',
    '/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i' => '<meta name="description" content="' . eph_esc($desc) . '" />',
    '/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i' => '<meta property="og:title" content="' . eph_esc($title) . '" />',
    '/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i' => '<meta property="og:description" content="' . eph_esc($desc) . '" />',
    '/<meta\s+name="twitter:card"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:card" content="' . eph_esc($card) . '" />',
    '/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:title" content="' . eph_esc($title) . '" />',
    '/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:description" content="' . eph_esc($desc) . '" />',
];

$censorWords = [
    'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'shitty',
    'bitch', 'bitches', 'asshole', 'bastard', 'cunt', 'dick', 'cock', 'pussy',
    'whore', 'slut', 'fag', 'faggot', 'nigger', 'nigga', 'retard', 'retarded', 'kys',
    'anjing', 'bangsat', 'bajingan', 'kontol', 'memek', 'jembut', 'ngentot',
    'pepek', 'lonte', 'perek', 'pelacur', 'goblok', 'goblog', 'tolol',
    'keparat', 'jancok', 'jancuk', 'kimak', 'pukimak', 'pantek', 'asu',
];
$censorRe = '/\b(' . implode('|', array_map(static fn($w) => preg_quote($w, '/'), $censorWords)) . ')(?:s|es|ed|ing|er|ers|nya|an)?\b/iu';
$censorFn = static fn(string $s): string => preg_replace_callback($censorRe, static function (array $m): string {
    $w = $m[0];
    $len = function_exists('mb_strlen') ? mb_strlen($w, 'UTF-8') : strlen($w);
    if ($len <= 2) return str_repeat('*', $len);
    $first = function_exists('mb_substr') ? mb_substr($w, 0, 1, 'UTF-8') : substr($w, 0, 1);
    return $first . str_repeat('*', $len - 1);
}, $s) ?? $s;
$title = $censorFn($title);
$desc = $censorFn($desc);
$replacements = [
    '/<title>.*?<\/title>/is' => '<title>' . eph_esc($title) . '</title>',
    '/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i' => '<meta name="description" content="' . eph_esc($desc) . '" />',
    '/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i' => '<meta property="og:title" content="' . eph_esc($title) . '" />',
    '/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i' => '<meta property="og:description" content="' . eph_esc($desc) . '" />',
    '/<meta\s+name="twitter:card"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:card" content="' . eph_esc($card) . '" />',
    '/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:title" content="' . eph_esc($title) . '" />',
    '/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i' => '<meta name="twitter:description" content="' . eph_esc($desc) . '" />',
];

foreach ($replacements as $pattern => $rep) {
    $html = preg_replace($pattern, $rep, $html, 1) ?? $html;
}

$extraMeta = '  <meta property="og:url" content="' . eph_esc($ogUrl) . '" />' . "\n";
if ($image !== '') {
    $extraMeta .= '  <meta property="og:image" content="' . eph_esc($image) . '" />' . "\n";
    $extraMeta .= '  <meta name="twitter:image" content="' . eph_esc($image) . '" />' . "\n";
}
$html = str_replace('</head>', $extraMeta . '</head>', $html);

header('Content-Type: text/html; charset=utf-8');
echo $html;
