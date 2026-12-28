import { z } from 'zod';
import { env } from '../config/env.js';
import { parse } from '../lib/http.js';
import { LIMITS, runPython } from '../services/execution/codeExecutionService.js';
import { issueTicket } from '../services/lsp/languageServerManager.js';

export async function run(req, res) {
  const { code, input } = parse(
    z.object({
      code: z.string().trim().min(1, 'Write some code first').max(LIMITS.code),
      input: z.string().max(LIMITS.input).default(''),
    }),
    req.body
  );
  res.json(await runPython(code, input));
}

export async function lspTicket(req, res) {
  // The site's proxy does not carry WebSockets, so point the browser at this server itself.
  const own = env.publicUrl && env.publicUrl !== env.frontendUrl ? env.publicUrl : `${req.protocol}://${req.get('host')}`;
  res.json({ url: `${own.replace(/^http/, 'ws')}/lsp?ticket=${issueTicket(req.user._id)}` });
}
