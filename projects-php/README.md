# ephoria / projects (PHP 8 Shared Hosting Edition)

Zero-dependency **PHP 8** backend for `ephoria / projects`, designed to run on standard **cPanel / DirectAdmin / LiteSpeed / Apache** shared web hosting (`public_html/`) without Node.js.

## Deploy to Shared Web Hosting

1. Upload the contents of `projects-php/` into your `public_html/` folder (or a subdomain root).
   - Make sure hidden files (`.htaccess` and `uploads/.htaccess`) are included.
   - Ensure `data/` and `uploads/` are writable by PHP (`0755` or `0775`).
2. *(Optional)* If your host enforces a small default PHP upload limit, set in **MultiPHP INI Editor** / **Select PHP Version**:
   - `upload_max_filesize = 26M`
   - `post_max_size = 32M`
3. *(Optional)* To tie uploads to your Catbox.moe account, set `CATBOX_USERHASH` in your hosting environment (or `.htaccess`: `SetEnv CATBOX_USERHASH yourhash`). If Catbox rejects the host IP, uploads automatically fall back to `uploads/`.
4. Open your domain in a browser (desktop or phone).

- **Seeded demo account:** `you` (or `you@ephoria.local`) / `ephoria-local`
- **Local test:** `php -S localhost:3001 router.php`
