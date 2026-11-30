const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

async function main() {
  const desktopDir = __dirname;
  const rootDir = path.resolve(desktopDir, '..');
  const rootDist = path.join(rootDir, 'dist');
  const desktopDist = path.join(desktopDir, 'dist');

  if (!fs.existsSync(path.join(rootDist, 'index.html'))) {
    throw new Error('Root dist/index.html not found. Please run "npm run build" in the repository root first.');
  }

  // 1. Copy built frontend into desktop/dist
  fs.rmSync(desktopDist, { recursive: true, force: true });
  fs.cpSync(rootDist, desktopDist, { recursive: true });

  // 2. Bundle shared Web-Standard music engine into Node CJS for Electron main process
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'shared', 'musicEdgeEngine.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: path.join(desktopDir, 'musicEdgeEngine.cjs'),
  });

  console.log('Desktop preparation completed successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
