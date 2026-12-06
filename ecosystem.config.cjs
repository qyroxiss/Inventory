// PM2 on the VPS (CloudPanel Node.js site inventory.qyroxis.com, site user `inventory`).
// Start from the repository folder:  pm2 start ecosystem.config.cjs
// Settings come from the .env file next to this one (never committed; see docs/VPS.md).
module.exports = {
  apps: [
    {
      name: 'inventory',
      cwd: __dirname,
      script: 'apps/api/src/server.ts',
      // Node reads .env itself; tsx runs the TypeScript directly, as in development.
      node_args: '--env-file=.env --import tsx',
      // server.ts closes the database on SIGINT; give it time before PM2 forces a stop.
      kill_timeout: 10000,
      max_memory_restart: '700M',
    },
  ],
};
