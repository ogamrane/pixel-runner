const fs = require("fs");
const path = require("path");

const root = process.cwd();
const outDir = path.join(root, "desktop-dist");
const files = ["index.html", "styles.css", "script.js"];

function ensureCleanDir(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(name) {
  const src = path.join(root, name);
  const dest = path.join(outDir, name);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required asset: ${name}`);
  }
  fs.copyFileSync(src, dest);
}

ensureCleanDir(outDir);
files.forEach(copyFile);

console.log(`Desktop assets prepared in ${outDir}`);
