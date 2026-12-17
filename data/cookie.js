// Optional YouTube cookies, used by yt-dlp for age-restricted / signed-in-only videos.
// Option A: set the env var YT_COOKIES to Netscape-format cookie text (use \n for newlines).
// Option B: paste Netscape-format cookie text between the backticks below.
// Option C: set "cookiesFromBrowser" in setting.json (e.g. "chrome", "firefox").
// NEVER share or commit this file once it holds real cookies: they give access to your account.

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'cookies.txt');

const COOKIE_TEXT = process.env.YT_COOKIES || `
`;

if (COOKIE_TEXT.trim()) {
  fs.writeFileSync(FILE, COOKIE_TEXT.replace(/\\n/g, '\n').trim() + '\n', { mode: 0o600 });
}

module.exports = {
  file: FILE,
  args(settings = {}) {
    if (settings.cookiesFromBrowser) return ['--cookies-from-browser', String(settings.cookiesFromBrowser)];
    return fs.existsSync(FILE) ? ['--cookies', FILE] : [];
  },
};
