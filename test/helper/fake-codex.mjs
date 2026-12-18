// Stands in for the codex command in the helper test: answers the status commands, and for
// `exec` reads the prompt, prints --json events and edits the first screen it finds.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const say = (o) => process.stdout.write(JSON.stringify(o) + '\n');
if (args[0] === '--version') { console.log('codex-cli 0.0.0-test'); process.exit(0); }
if (args[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
if (args[0] === 'mcp') { console.log('Name       Url\npowerlibs  https://www.powerlibs.com/api/mcp'); process.exit(0); }
if (args[0] !== 'exec') process.exit(2);

const dir = args[args.indexOf('-C') + 1];
const last = args[args.indexOf('-o') + 1];
const prompt = readFileSync(0, 'utf8');
if (!/PowerLibs/.test(prompt)) { console.error('prompt has no PowerLibs'); process.exit(3); }
if (process.env.FAKE_CODEX_FAIL) { console.error('boom'); process.exit(1); }
if (process.env.FAKE_CODEX_SLOW) await new Promise((r) => setTimeout(r, 60000));
say({ type: 'thread.started', thread_id: 't' });
say({ type: 'item.started', item: { id: '1', type: 'mcp_tool_call', server: 'powerlibs', tool: 'get_yaml_syntax_guide' } });
say({ type: 'item.completed', item: { id: '1', type: 'mcp_tool_call', server: 'powerlibs', tool: 'get_yaml_syntax_guide' } });
const src = existsSync(join(dir, 'Src')) ? join(dir, 'Src') : dir;
const screen = readdirSync(src).find((n) => n.endsWith('.pa.yaml') && !n.startsWith('App') && !n.startsWith('_') && n !== 'AllScreens.pa.yaml');
const p = join(src, screen);
// Adds an OnVisible to the screen, the way a real run might wire logic.
const text = readFileSync(p, 'utf8');
writeFileSync(p, /^Screens:/m.test(text)
  ? text.replace(/^(  [^\n]+:\n    Properties:\n)/m, '$1      OnVisible: =Set(varProcessed, true)\n')
  : text.replace(/^(    Properties:\n)/m, '$1      Tooltip: ="varProcessed"\n'));
say({ type: 'item.completed', item: { id: '2', type: 'file_change', changes: [{ path: p, kind: 'update' }] } });
const formulas = join(src, 'App.pa.yaml');
if (existsSync(formulas)) writeFileSync(formulas, readFileSync(formulas, 'utf8').replace(/(Formulas: \|-\n      =)/, '$1ProcessedBy = "codex";\n      '));
const tf = join(dir, 'App.Formulas.txt');
if (existsSync(tf)) writeFileSync(tf, 'ProcessedBy = "codex";\n' + readFileSync(tf, 'utf8'));
say({ type: 'item.completed', item: { id: '3', type: 'agent_message', text: `- Added OnVisible to ${screen}` } });
writeFileSync(last, `- Added OnVisible to ${screen}\n`);
say({ type: 'turn.completed', usage: {} });
