#!/usr/bin/env node

import { parseArgs } from 'node:util';
import { startServer } from '../dist-server/server/index.js';

const { values } = parseArgs({
  options: {
    port: { type: 'string', short: 'p' },
    cwd: { type: 'string' },
    'no-open': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
  strict: true,
});

if (values.help) {
  console.log(`
agora — Claude Agent SDK session visualizer

Usage:
  agora [options]

Options:
  -p, --port <port>  Port to run on (default: 3001)
  --cwd <dir>        Default working directory for agent sessions
  --no-open          Don't open browser automatically
  -h, --help         Show this help
`);
  process.exit(0);
}

startServer({
  port: values.port ? Number(values.port) : undefined,
  cwd: values.cwd ?? undefined,
  open: !values['no-open'],
});
