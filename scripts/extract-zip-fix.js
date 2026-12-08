// Preloaded by the package/make scripts (node --require).
//
// On Node 26, extract-zip (used by @electron/packager to unpack the Electron runtime) stops
// partway through and lets the process exit with code 0, so `npm run make` "succeeds" without
// producing anything. On Windows, route every require('extract-zip') to the built-in tar.exe,
// which reads zip files. Other platforms are left untouched.
if (process.platform === 'win32') {
    const Module = require('module');
    const path = require('path');
    const fs = require('fs');
    const { execFileSync } = require('child_process');

    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    if (fs.existsSync(tar)) {
        const extractZip = async (zipPath, { dir }) => {
            fs.mkdirSync(dir, { recursive: true });
            execFileSync(tar, ['-xf', zipPath, '-C', dir], { windowsHide: true, stdio: 'ignore' });
        };
        const shimPath = path.join(__dirname, '__extract-zip-via-tar__.js');
        require.cache[shimPath] = { id: shimPath, filename: shimPath, loaded: true, exports: extractZip };

        const resolveFilename = Module._resolveFilename;
        Module._resolveFilename = function (request, ...rest) {
            if (request === 'extract-zip') return shimPath;
            return resolveFilename.call(this, request, ...rest);
        };
    }
}
