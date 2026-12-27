// Run by hand: docker compose exec updater node apps/updater/src/restore.ts [backup]
import { connect } from './connect.ts';

const [name] = process.argv.slice(2);
const updater = await connect();

if (name) {
  await updater.restore(name);
  console.log('Restored. All devices send their data again when they connect.');
} else {
  const backups = await updater.backups.list();
  console.log(backups.map((backup) => backup.name).join('\n') || 'There are no backups.');
}
