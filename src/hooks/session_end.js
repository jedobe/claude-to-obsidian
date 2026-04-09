#!/usr/bin/env node
/**
 * Claude Code hook: SessionStop / PostToolUse
 * Triggered when a session ends — exports the session to Obsidian.
 *
 * Installed at: ~/.claude/hooks/cto_session_end.js
 * Hook config (settings.json):
 *   { "hooks": { "Stop": [{ "type": "command", "command": "node ~/.claude/hooks/cto_session_end.js" }] } }
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// Read hook input from stdin
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', async () => {
  try {
    const hookData = JSON.parse(input || '{}');
    const sessionId = hookData.session_id;

    if (!sessionId) process.exit(0);

    // Load config
    const configPath = path.join(os.homedir(), '.claude', 'hooks', 'cto_config.json');
    if (!fs.existsSync(configPath)) process.exit(0);
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

    const { readSession, getSessionFiles } = require('./cto_reader');
    const { convertSession } = require('./cto_converter');
    const { writeToVault, isAlreadyExported } = require('./cto_writer');

    // Find the JSONL file for this session
    const allFiles = getSessionFiles();
    const sessionFile = allFiles.find(f => f.sessionId === sessionId);
    if (!sessionFile) process.exit(0);

    if (isAlreadyExported(config.vaultPath, sessionId)) process.exit(0);

    const messages = await readSession(sessionFile.filePath);
    const converted = convertSession(messages, sessionId, sessionFile.project);
    if (!converted) process.exit(0);

    const { filePath } = writeToVault(config.vaultPath, converted);
    process.stderr.write(`[claude-to-obsidian] Saved: ${filePath}\n`);
  } catch (e) {
    process.stderr.write(`[claude-to-obsidian] Error: ${e.message}\n`);
  }
  process.exit(0);
});
