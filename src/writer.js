/**
 * Writes converted sessions to the Obsidian vault
 */
const fs = require('fs');
const path = require('path');

function sanitizeFilename(name) {
  return name
    .replace(/[\x00-\x1F\x7F]/g, ' ')   // control characters (including \b, \n, \r)
    .replace(/[<>:"/\\|?*]/g, ' ')        // Windows reserved filename chars
    .replace(/\s+/g, ' ')
    .trim();
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * Write a session markdown file to the vault.
 * Organizes as: <vault>/Claude Sessions/<YYYY-MM>/<YYYY-MM-DD title sessionId8.md>
 */
function writeToVault(vaultPath, session) {
  const { markdown, title, date, sessionId } = session;

  const yearMonth = date.slice(0, 7); // "2026-04"
  const shortId = sessionId.slice(0, 8);
  const safeTitle = sanitizeFilename(title);
  const filename = `${date} ${safeTitle} ${shortId}.md`;

  const dirPath = path.join(vaultPath, 'Claude Sessions', yearMonth);
  ensureDir(dirPath);

  const filePath = path.join(dirPath, filename);

  // Don't overwrite existing files (session already exported)
  if (fs.existsSync(filePath)) return { filePath, skipped: true };

  fs.writeFileSync(filePath, markdown, 'utf8');
  return { filePath, skipped: false };
}

/**
 * Check if a session has already been exported (by sessionId in any existing file)
 */
function isAlreadyExported(vaultPath, sessionId) {
  const shortId = sessionId.slice(0, 8);
  const sessionsDir = path.join(vaultPath, 'Claude Sessions');
  if (!fs.existsSync(sessionsDir)) return false;

  const months = fs.readdirSync(sessionsDir);
  for (const month of months) {
    const monthDir = path.join(sessionsDir, month);
    if (!fs.statSync(monthDir).isDirectory()) continue;
    const files = fs.readdirSync(monthDir);
    if (files.some(f => f.includes(shortId))) return true;
  }
  return false;
}

module.exports = { writeToVault, isAlreadyExported };
