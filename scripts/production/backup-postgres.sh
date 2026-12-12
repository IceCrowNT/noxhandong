#!/usr/bin/env bash
set -euo pipefail
umask 077

# Scheduled jobs use libpq's PGDATABASE, PGUSER and .pgpass. Keep support
# for callers that export the project's Prisma connection URL.
if [[ -z ${PGDATABASE:-} ]]; then
  : "${DATABASE_URL:?Set DATABASE_URL or PGDATABASE}"
  # pg_dump uses libpq and does not recognize Prisma's schema parameter.
  # Supply the password through the environment so it stays out of argv.
  export PGPASSWORD
  PGPASSWORD=$(node -e 'process.stdout.write(decodeURIComponent(new URL(process.env.DATABASE_URL).password) || process.env.PGPASSWORD || "")')
  PGDATABASE=$(node -e 'const u = new URL(process.env.DATABASE_URL); u.searchParams.delete("schema"); u.password = ""; process.stdout.write(u.href)')
fi

BACKUP_DIR="${BACKUP_DIR:-$PWD/.local/db-backups}"
mkdir -p -- "$BACKUP_DIR"
timestamp=$(date +%Y%m%d-%H%M%S)
output_file="$BACKUP_DIR/apartment_fee_reviewer-$timestamp.dump"
temporary_file=$(mktemp "$BACKUP_DIR/.pgdump.XXXXXXXX")
trap 'rm -f -- "$temporary_file"' EXIT

pg_dump --no-password --dbname="$PGDATABASE" --format=custom --no-owner --no-privileges --file="$temporary_file"
pg_restore --list "$temporary_file" > /dev/null
ln -- "$temporary_file" "$output_file"
printf 'Database dump: %s\n' "$output_file"

if [[ -n ${RCLONE_DEST:-} ]]; then
  public_dir="${PUBLIC_UPLOADS_DIR:-$PWD/public/uploads}"
  admin_dir="${ADMIN_UPLOADS_DIR:-$PWD/.local/admin-uploads}"
  for dir in "$public_dir" "$admin_dir"; do
    [[ -d $dir ]] || { printf 'Missing uploads directory: %s\n' "$dir" >&2; exit 1; }
  done
  rclone copy --checksum --immutable "$public_dir" "$RCLONE_DEST/Media/public_uploads"
  rclone copy --checksum --immutable "$admin_dir" "$RCLONE_DEST/Media/admin_uploads"
  rclone check --one-way "$public_dir" "$RCLONE_DEST/Media/public_uploads"
  rclone check --one-way "$admin_dir" "$RCLONE_DEST/Media/admin_uploads"
  rclone copyto --checksum --immutable "$output_file" "$RCLONE_DEST/${output_file##*/}"
  rclone check --one-way --include "/${output_file##*/}" "$BACKUP_DIR" "$RCLONE_DEST"
  printf 'Verified database dump and both media directories on %s\n' "$RCLONE_DEST"
fi
