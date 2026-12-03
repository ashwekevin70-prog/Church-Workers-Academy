# Disaster recovery

What to do when the server is lost, the database is damaged, or something was deleted by mistake.

## What is protected
- **Every day** the Academy makes one backup of the whole database and every uploaded file (handouts, documents, brand images, store files).
- It is **compressed and encrypted** (AES-256-GCM) with your `BACKUP_PASSPHRASE`, then **copied to your off-site bucket** (`BACKUP_S3_*`).
- The newest 14 copies are also kept on the server in `backups/encrypted/`. Keep old copies off-site by setting a lifecycle rule on the bucket (for example keep 90 days).
- **Every week** the Academy downloads the newest off-site copy, decrypts it, opens the database, runs an integrity check and counts users. The result shows under **Admin > Backups**. A red "Problem" means act the same day.
- The older 6-hourly plain copies in `backups/` stay as a quick local safety net.

## One-time set-up (do this before launch)
1. Create a bucket at Backblaze B2, Cloudflare R2, Wasabi or AWS S3. Make it **private**. Create a key that can read and write only that bucket.
2. Put the `BACKUP_S3_*` values and a long `BACKUP_PASSPHRASE` in your host settings (see `.env.example`).
3. Store the passphrase in two safe places away from the server (a password manager and a sealed copy with a trusted church officer). **If it is lost, the backups are unreadable.**
4. Restart, open **Admin > Backups**, press **Back up and test restore**, and confirm both lines say OK.

## Restore after a disaster
1. Get a new server with the same app code and the same environment settings (`APP_SECRET`, `BASE_URL`, payment and email keys, `BACKUP_*`). Keep `APP_SECRET` unchanged, or every student is signed out and 2-step login secrets must be re-enrolled.
2. Download the newest `.cwab` file from the bucket (or `backups/encrypted/` if the disk survived).
3. Run, with the app **stopped**:
   `BACKUP_PASSPHRASE='your phrase' node scripts/restore.mjs academy-YYYYMMDDTHH.cwab /data`
   The folder you give must be empty. It receives `academy.db` and `storage/`.
4. Start the app with `DATA_DIR=/data`. Sign in, check Admin > Students and Payments, and open one certificate verification link.
5. Tell students if the last day of work (up to 24 hours) was lost: payments are recoverable from Paystack's dashboard; ask affected students to resubmit assignments.

## Restore one mistake (deleted record)
Restore the backup into a **scratch folder** (step 3 above with another folder), open `academy.db` there with any SQLite tool, copy the rows you need, and put them back. Never overwrite the live database for a small mistake.

## Targets
- Recovery point: at most 24 hours of data.
- Recovery time: about 1 hour once a server and the files are available.

## Checklist each term
- Admin > Backups shows OK for daily and weekly tests.
- The passphrase is still in both safe places.
- A person other than the one who set it up has read this page.
- Once a year, do a real restore onto a spare server.
