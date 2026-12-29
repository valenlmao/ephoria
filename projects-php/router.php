<?php
// Local development router for `php -S localhost:3001 router.php`
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (str_starts_with($path, '/api/')) {
    require __DIR__ . '/api.php';
    return true;
}
if (str_starts_with($path, '/data/')) {
    http_response_code(403);
    return true;
}
$file = __DIR__ . $path;
if ($path !== '/' && is_file($file)) {
    return false;
}
readfile(__DIR__ . '/index.html');
return true;
