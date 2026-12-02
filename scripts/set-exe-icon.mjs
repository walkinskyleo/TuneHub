import { rcedit } from 'rcedit';

const [exePath, iconPath] = process.argv.slice(2);
if (!exePath || !iconPath) {
  console.error('usage: node scripts/set-exe-icon.mjs <exe> <ico>');
  process.exit(2);
}

try {
  await rcedit(exePath, { icon: iconPath });
  console.log(`[icon] ${exePath} <- ${iconPath}`);
} catch (error) {
  console.error(`[icon] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
