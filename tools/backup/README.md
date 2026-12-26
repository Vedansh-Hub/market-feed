# Backups: what there is, and how to put one back

- **Every night after 2 AM IST** `worker/backup.js` copies everything into Cloudflare's file storage R2 (private bucket
  `mktflash-backups`): last 7 days, 8 weekly, 12 monthly. List, "Back up now" and downloads: Console → System → Backups.
- **Once a month** the owner downloads one copy, so one exists outside Cloudflare. It holds readers' private notes: never share it.
- **Synced Notebooks and settings** stay in a monthly copy only until it is about 8 weeks old, then they are taken out of it (`stripSync`).
  Codes a reader deleted ("Delete my synced data") are listed beside the copies under `gone/`, so they stay deleted after a restore.
- `/health` says so when there was no complete copy for 30 hours (UptimeRobot then writes to the owner).
- Not in a copy: the X login (connect X again in the Console), pictures waiting in the X queue, the list of phones with
  notifications (each phone signs up again by itself), secret keys (made again), the code (GitHub).

## A mistake in the last 30 days: Cloudflare's own undo
The whole main database goes back to that minute (everything saved after it is lost too). It prints a bookmark: with that the undo can be undone.

    npx wrangler d1 time-travel restore mktflash-archive --timestamp="2026-12-26T09:00:00Z"

## Older, or the database is gone: a backup
1. Put it into a NEW database (the tool refuses the live one):

       node tools/backup/restore.mjs --from r2:latest --to d1:mktflash-archive-2 --check

   Another copy: `r2:2026-12-26-0201`. From the downloaded file: `--from mktflash-backup-….jsonl.gz`. It needs CLOUDFLARE_API_TOKEN and
   CLOUDFLARE_ACCOUNT_ID, so on GitHub it runs in a workflow (copy "Backup restore test" without its last step).
2. In `.github/workflows/deploy-worker.yml` change the name `mktflash-archive` to the new one and deploy. The site uses it from then on.
   Readers' deleted data that was still in the copy is removed again by the Worker at 3:47 AM IST (`goneAgain`); don't wait with switching over for it.
3. Connect X again in the Console.

Only some rows are lost (one table, one reader)? Restore into a folder (`--to some-folder`: ordinary SQLite files) and copy just those back.

The chat room and visitor numbers live in their own stores. The tool puts them into files; loading them back into the live
stores has no button yet (it would be written when needed).

## Practice
Workflow "Backup restore test" (by hand): newest backup → separate test database → every table compared → deleted.
