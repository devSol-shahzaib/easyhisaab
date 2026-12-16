import { execSync } from 'node:child_process';

/** Bring the test database to the latest schema with the same command used everywhere else. */
export default function setup() {
  try {
    execSync('pnpm migration:run', { stdio: 'pipe', env: process.env });
  } catch (e) {
    const { stdout, stderr } = e as { stdout: Buffer; stderr: Buffer };
    throw new Error(
      `Migrations failed:\n${stdout.toString()}${stderr.toString()}`,
      { cause: e },
    );
  }
}
