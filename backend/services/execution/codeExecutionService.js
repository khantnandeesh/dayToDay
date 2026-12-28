import { spawn } from 'node:child_process';
import { isProduction } from '../../config/env.js';

/**
 * Runs Python for signed-in users.
 *
 * In production the code always runs on an outside sandbox (OnlineCompiler.io with a key, otherwise
 * Wandbox), never on this server, where it could read secrets and other people's data.
 */
export const LIMITS = { code: 100 * 1024, input: 100 * 1024, output: 256 * 1024, seconds: 20 };

const clip = (text) => {
  const value = String(text || '');
  return value.length > LIMITS.output ? `${value.slice(0, LIMITS.output)}\n[Output truncated]` : value;
};

async function post(url, body, headers = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout((LIMITS.seconds + 5) * 1000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function onlineCompiler(code, input) {
  const data = await post(
    'https://api.onlinecompiler.io/api/run-code-sync',
    { compiler: 'python-3.12', code, input },
    { Authorization: process.env.ONLINE_COMPILER_API_KEY }
  );
  const error = data.error || data.stderr || '';
  return { output: data.output || data.stdout || '', error, exitCode: data.exitCode ?? (error ? 1 : 0), runner: 'onlinecompiler.io' };
}

async function wandbox(code, input) {
  const data = await post('https://wandbox.org/api/compile.json', { compiler: 'cpython-3.12.7', code, stdin: input });
  const exitCode = Number.parseInt(data.status, 10);
  return {
    output: data.program_output || '',
    error: data.program_error || data.compiler_error || data.signal || '',
    exitCode: Number.isNaN(exitCode) ? 1 : exitCode,
    runner: 'wandbox.org',
  };
}

function local(code, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON_PATH || 'python3', ['-I', '-u', '-c', code], {
      env: { PATH: process.env.PATH, PYTHONIOENCODING: 'utf-8' },
      timeout: LIMITS.seconds * 1000,
      killSignal: 'SIGKILL',
    });
    let output = '';
    let error = '';
    child.stdout.on('data', (chunk) => (output.length < LIMITS.output ? (output += chunk) : child.kill('SIGKILL')));
    child.stderr.on('data', (chunk) => (error.length < LIMITS.output ? (error += chunk) : child.kill('SIGKILL')));
    child.on('error', reject);
    child.on('close', (exitCode, signal) =>
      resolve({
        output,
        error: signal ? `${error}\nStopped: over the time or output limit.`.trim() : error,
        exitCode: exitCode ?? 124,
        runner: 'local',
      })
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

export async function runPython(code, input = '') {
  const runners = isProduction ? [] : [local];
  if (process.env.ONLINE_COMPILER_API_KEY) runners.push(onlineCompiler);
  runners.push(wandbox);

  const startedAt = Date.now();
  for (const run of runners) {
    try {
      const result = await run(code, input);
      return {
        ...result,
        output: clip(result.output),
        error: clip(result.error),
        success: result.exitCode === 0,
        seconds: (Date.now() - startedAt) / 1000,
      };
    } catch (error) {
      console.error(`Python runner ${run.name} failed:`, error.message);
    }
  }
  return { success: false, output: '', error: 'The Python runner is not available right now. Try again.', exitCode: 1, seconds: 0 };
}
