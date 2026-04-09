/**
 * Reads Claude Code session JSONL files from ~/.claude/projects/
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const os = require('os');

const CLAUDE_PROJECTS_DIR = path.join(os.homedir(), '.claude', 'projects');

function getSessionFiles() {
  const files = [];
  if (!fs.existsSync(CLAUDE_PROJECTS_DIR)) return files;

  const projects = fs.readdirSync(CLAUDE_PROJECTS_DIR);
  for (const project of projects) {
    const projectPath = path.join(CLAUDE_PROJECTS_DIR, project);
    if (!fs.statSync(projectPath).isDirectory()) continue;

    const entries = fs.readdirSync(projectPath);
    for (const entry of entries) {
      if (entry.endsWith('.jsonl')) {
        files.push({
          sessionId: entry.replace('.jsonl', ''),
          project: project,
          filePath: path.join(projectPath, entry),
        });
      }
    }
  }
  return files;
}

async function readSession(filePath) {
  const messages = [];
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      messages.push(entry);
    } catch (e) {
      // skip malformed lines
    }
  }
  return messages;
}

module.exports = { getSessionFiles, readSession, CLAUDE_PROJECTS_DIR };
