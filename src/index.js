#!/usr/bin/env node
/**
 * claude-to-obsidian CLI
 *
 * Commands:
 *   npx claude-to-obsidian          → interactive setup / install hooks
 *   npx claude-to-obsidian export   → export all existing sessions to Obsidian
 *   npx claude-to-obsidian install  → install Claude Code hooks only
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');

const { getSessionFiles, readSession } = require('./reader');
const { convertSession } = require('./converter');
const { writeToVault, isAlreadyExported } = require('./writer');

const CONFIG_PATH = path.join(os.homedir(), '.claude', 'hooks', 'cto_config.json');
const HOOKS_DIR = path.join(os.homedir(), '.claude', 'hooks');
const SETTINGS_PATH = path.join(os.homedir(), '.claude', 'settings.json');

// ─── helpers ────────────────────────────────────────────────────────────────

function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  }
  return null;
}

function saveConfig(config) {
  fs.mkdirSync(HOOKS_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
}

function ask(rl, question) {
  return new Promise(resolve => rl.question(question, resolve));
}

// ─── install hooks ──────────────────────────────────────────────────────────

function installHooks(hookScriptPath) {
  let settings = {};
  if (fs.existsSync(SETTINGS_PATH)) {
    settings = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  }

  settings.hooks = settings.hooks || {};
  settings.hooks.Stop = settings.hooks.Stop || [];

  const hookEntry = {
    type: 'command',
    command: `node "${hookScriptPath}"`,
    async: true,
  };

  const alreadyInstalled = settings.hooks.Stop.some(
    h => h.command && h.command.includes('cto_session_end')
  );

  if (!alreadyInstalled) {
    settings.hooks.Stop.push(hookEntry);
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf8');
    console.log('✓ Hook installed in ~/.claude/settings.json');
  } else {
    console.log('✓ Hook already installed');
  }
}

function copyHookFiles(config) {
  fs.mkdirSync(HOOKS_DIR, { recursive: true });

  const srcDir = path.join(__dirname);
  const filesToCopy = [
    ['reader.js', 'cto_reader.js'],
    ['converter.js', 'cto_converter.js'],
    ['writer.js', 'cto_writer.js'],
    ['hooks/session_end.js', 'cto_session_end.js'],
  ];

  for (const [src, dest] of filesToCopy) {
    fs.copyFileSync(path.join(srcDir, src), path.join(HOOKS_DIR, dest));
  }

  const hookScriptPath = path.join(HOOKS_DIR, 'cto_session_end.js');
  // Fix requires inside copied hook to point to hook dir
  let hookContent = fs.readFileSync(hookScriptPath, 'utf8');
  hookContent = hookContent
    .replace("require('./cto_reader')", `require('${path.join(HOOKS_DIR, 'cto_reader.js').replace(/\\/g, '\\\\')}')`)
    .replace("require('./cto_converter')", `require('${path.join(HOOKS_DIR, 'cto_converter.js').replace(/\\/g, '\\\\')}')`)
    .replace("require('./cto_writer')", `require('${path.join(HOOKS_DIR, 'cto_writer.js').replace(/\\/g, '\\\\')}')`)
    .replace("require('./cto_config.json')", `require('${CONFIG_PATH.replace(/\\/g, '\\\\')}')`)
  fs.writeFileSync(hookScriptPath, hookContent, 'utf8');

  return hookScriptPath;
}

// ─── export all sessions ─────────────────────────────────────────────────────

async function exportAll(config) {
  const files = getSessionFiles();
  console.log(`\nFound ${files.length} session(s) in ~/.claude/projects/\n`);

  let exported = 0;
  let skipped = 0;

  for (const file of files) {
    if (isAlreadyExported(config.vaultPath, file.sessionId)) {
      skipped++;
      continue;
    }

    const messages = await readSession(file.filePath);
    const converted = convertSession(messages, file.sessionId, file.project);

    if (!converted) {
      skipped++;
      continue;
    }

    const { filePath, skipped: fileSkipped } = writeToVault(config.vaultPath, converted);
    if (fileSkipped) {
      skipped++;
    } else {
      console.log(`  ✓ ${path.basename(filePath)}`);
      exported++;
    }
  }

  console.log(`\nDone. Exported: ${exported}, Skipped: ${skipped}`);
  console.log(`\nCheck your vault: ${path.join(config.vaultPath, 'Claude Sessions')}`);
}

// ─── interactive setup ───────────────────────────────────────────────────────

async function setup() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('\n╔════════════════════════════════════╗');
  console.log('║      claude-to-obsidian setup      ║');
  console.log('╚════════════════════════════════════╝\n');

  const existing = loadConfig();
  const defaultVault = existing?.vaultPath || '';

  const vaultPrompt = defaultVault
    ? `Obsidian vault path [${defaultVault}]: `
    : 'Obsidian vault path: ';

  let vaultPath = (await ask(rl, vaultPrompt)).trim() || defaultVault;
  rl.close();

  if (!vaultPath) {
    console.error('Error: vault path is required.');
    process.exit(1);
  }

  vaultPath = vaultPath.replace(/^["']|["']$/g, ''); // strip quotes
  if (!fs.existsSync(vaultPath)) {
    console.error(`Error: path does not exist: ${vaultPath}`);
    process.exit(1);
  }

  const config = { vaultPath };
  saveConfig(config);
  console.log(`\n✓ Config saved to ${CONFIG_PATH}`);

  const hookScript = copyHookFiles(config);
  installHooks(hookScript);

  console.log('\n─────────────────────────────────────');
  console.log('Setup complete! Exporting existing sessions...\n');
  await exportAll(config);
}

// ─── main ────────────────────────────────────────────────────────────────────

const [, , command] = process.argv;

(async () => {
  if (command === 'export') {
    const config = loadConfig();
    if (!config) {
      console.error('Not configured yet. Run: npx claude-to-obsidian');
      process.exit(1);
    }
    await exportAll(config);
  } else if (command === 'install') {
    const config = loadConfig();
    if (!config) {
      console.error('Not configured yet. Run: npx claude-to-obsidian');
      process.exit(1);
    }
    const hookScript = copyHookFiles(config);
    installHooks(hookScript);
  } else {
    await setup();
  }
})();
