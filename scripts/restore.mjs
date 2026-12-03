// Restore a Church Workers Academy backup.
//   BACKUP_PASSPHRASE=... node scripts/restore.mjs academy-2026110418.cwab /path/to/new/data-folder
// The folder receives academy.db and storage/. Stop the app first, then point DATA_DIR at the folder (or copy the files into place).
import fs from 'node:fs';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'cwa-restore-tool-'));
const {extractBackup} = await import('../lib/backup.js');
const [file, dest] = process.argv.slice(2), pass = process.env.BACKUP_PASSPHRASE;
if (!file || !dest || !pass) { console.error('Usage: BACKUP_PASSPHRASE=... node scripts/restore.mjs <backup.cwab> <destination-folder>'); process.exit(1); }
if (fs.existsSync(path.join(dest, 'academy.db'))) { console.error('The destination already holds a database. Choose an empty folder so nothing is overwritten.'); process.exit(1); }
const files = await extractBackup(file, pass, dest);
console.log(`Restored ${files.length} files into ${dest}. Start the app with DATA_DIR=${path.resolve(dest)}`);
process.exit(0);
