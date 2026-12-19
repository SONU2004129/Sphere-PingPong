const fs = require('node:fs');
const path = require('node:path');
const assets = ['index.html', 'style.css', 'game.js', 'peerjs.min.js', 'manifest.json', 'sw.js'];
const output = path.join(__dirname, 'www');
fs.mkdirSync(output, { recursive: true });
for (const file of fs.readdirSync(output)) {
  if (!assets.includes(file)) throw new Error('Unexpected file in www: ' + file);
}
for (const file of assets) {
  fs.copyFileSync(path.join(__dirname, file), path.join(output, file));
}
