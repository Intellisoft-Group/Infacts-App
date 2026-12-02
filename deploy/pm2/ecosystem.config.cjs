/**
 * Infacts only — one PM2 app on this VPS.
 * Future projects: separate ecosystem files + ports (3001, 3002, …).
 * Start: pm2 start /var/www/infacts/deploy/pm2/ecosystem.config.cjs
 */
module.exports = {
  apps: [
    {
      name: "infacts-web",
      cwd: "/var/www/infacts/apps/web",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        PORT: "3000",
      },
      max_memory_restart: "512M",
    },
  ],
};
