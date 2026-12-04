/**
 * Infacts only — web + continuous feed pipeline on this VPS.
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
    {
      name: "infacts-pipeline",
      cwd: "/var/www/infacts/apps/web",
      // Continuous ingest → summarize → publish (replaces ingest/process crons).
      script: "npm",
      args: "run jobs:continuous-pipeline",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
      },
      max_memory_restart: "400M",
      kill_timeout: 15000,
      restart_delay: 3000,
    },
  ],
};
