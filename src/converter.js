/**
 * Converts Claude Code session messages to Obsidian-flavored Markdown
 */

// Tags injected by Claude Code internals — not real user content
const INTERNAL_TAG_RE = /<(command-name|command-message|command-args|local-command-stdout|local-command-caveat|antml:function_calls|antml:invoke)[^>]*>/;

function extractText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';

  return content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('\n');
}

function isInternalMessage(text) {
  return INTERNAL_TAG_RE.test(text);
}

function formatTimestamp(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Convert Claude project directory name back to a path.
 * e.g. "C--Users-js-han-Dev-my-project" → "C:/Users/js.han/Dev/my-project"
 *
 * The encoding Claude uses:
 *   - Drive letter separator ":" becomes first "--"
 *   - Path separator "\" or "/" becomes "--"
 *   - Hyphens within names stay as single "-"
 *
 * Strategy: split on "--" then rejoin with "/"
 */
function projectDirToPath(projectDir) {
  const parts = projectDir.split('--');
  if (parts.length < 2) return projectDir;
  // First part is drive letter (e.g. "C"), rest are path segments
  return parts[0] + ':/' + parts.slice(1).join('/');
}

function convertSession(messages, sessionId, projectDir) {
  // Filter to only real conversation turns (exclude meta / internal messages)
  const turns = messages.filter(m => {
    if (m.type !== 'user' && m.type !== 'assistant') return false;
    if (m.isMeta) return false;
    if (!m.message?.content) return false;
    const text = extractText(m.message.content);
    if (m.type === 'user' && isInternalMessage(text)) return false;
    return true;
  });

  if (turns.length === 0) return null;

  const firstTurn = turns[0];
  const lastTurn = turns[turns.length - 1];

  const startDate = firstTurn.timestamp ? new Date(firstTurn.timestamp) : new Date();

  const dateStr = startDate.toISOString().slice(0, 10);
  const timeStr = startDate.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Use actual cwd from message data; fall back to decoding the project dir name
  const cwd = (firstTurn.cwd || '').replace(/\\/g, '/');
  const projectPath = cwd || projectDirToPath(projectDir);
  const model = messages.find(m => m.type === 'assistant')?.message?.model || '';

  // Title: first real user message, truncated
  const firstUserText = extractText(
    turns.find(m => m.type === 'user')?.message?.content || ''
  ).trim();
  const title =
    firstUserText.slice(0, 60).replace(/\n/g, ' ').trim() || sessionId.slice(0, 8);

  // Frontmatter
  const frontmatter = [
    '---',
    `date: ${dateStr}`,
    `time: "${timeStr}"`,
    `session_id: ${sessionId}`,
    `project: "${projectPath}"`,
    cwd ? `cwd: "${cwd}"` : '',
    model ? `model: ${model}` : '',
    `tags: [claude, claude-code]`,
    '---',
  ]
    .filter(Boolean)
    .join('\n');

  // Conversation body
  const body = turns
    .map(m => {
      const role = m.type === 'user' ? '**You**' : '**Claude**';
      const time = formatTimestamp(m.timestamp);
      const text = extractText(m.message.content).trim();
      if (!text) return null;
      return `### ${role} ${time ? `_(${time})_` : ''}\n\n${text}`;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');

  const markdown = `${frontmatter}\n\n# ${title}\n\n${body}\n`;

  return { markdown, title, date: dateStr, sessionId };
}

module.exports = { convertSession };
