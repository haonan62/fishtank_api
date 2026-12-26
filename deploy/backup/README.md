# Backups off the server

Every Sunday at 03:00 systemd makes a backup and copies it to a private Google Cloud Storage bucket. The server's key can only
add files there, not read, replace or delete them, so whoever breaks into the server cannot destroy the copies.
They are deleted after 28 days, and Google keeps them 7 days more. A backup is about 150 KB, well within the
[free 5 GB](https://docs.cloud.google.com/free/docs/free-cloud-features) in `us-west1`, `us-central1` and `us-east1`.

## Is it still working?

There is no alert, so look now and then. The newest file should be less than eight days old:

```bash
gcloud storage ls -l "gs://<bucket>"
```

When it is not, this says why, on the server:

```bash
sudo journalctl -u fishtank-backup.service -n 30 --no-pager
```

## Restoring on a new server

Set up the app as in the [README](../../README.md#deployment), then get the newest backup with your own Google login:

```bash
gcloud storage cp "gs://<bucket>/<file>" .
```

Put it in place, the app upgrades an older database when it starts:

```bash
docker compose stop web
```

```bash
gunzip -c <file> | docker compose run --rm --no-deps -T web sh -c 'cd /app/instance && rm -f fishtank.db-wal fishtank.db-shm && cat > fishtank.db'
```

```bash
docker compose up -d web
```

The login settings in `.env` are not in the backup, make them again with [deploy/auth0](../auth0/README.md). With another
`FISHTANK_SECRET_KEY` everyone logs in once more. To get back a copy deleted in the last 7 days, use `gcloud storage restore`.

## Setting it up

With your own Google login, names of buckets are shared by everyone, so pick one nobody has:

```bash
gcloud storage buckets create "gs://<bucket>" --location us-west1 --uniform-bucket-level-access --public-access-prevention --soft-delete-duration 7d
```

```bash
echo '{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 28}}]}' > lifecycle.json && gcloud storage buckets update "gs://<bucket>" --lifecycle-file lifecycle.json
```

```bash
gcloud iam service-accounts create fishtank-backup
```

```bash
gcloud storage buckets add-iam-policy-binding "gs://<bucket>" --member "serviceAccount:fishtank-backup@<project>.iam.gserviceaccount.com" --role roles/storage.objectCreator
```

A new bucket also lets editors of the project in, and a server's built-in account is often one. Take that away:

```bash
for role in legacyBucketOwner legacyObjectOwner; do gcloud storage buckets remove-iam-policy-binding "gs://<bucket>" --member "projectEditor:<project>" --role "roles/storage.$role"; done
```

```bash
gcloud iam service-accounts keys create key.json --iam-account "fishtank-backup@<project>.iam.gserviceaccount.com"
```

On the server, with this folder and `key.json`, `gcloud` and `curl` installed, and the project in `/opt/fishtank`:

```bash
sudo install -d -m 700 /etc/fishtank-backup && sudo install -m 600 key.json /etc/fishtank-backup/ && echo 'BACKUP_BUCKET=<bucket>' | sudo tee /etc/fishtank-backup/settings
```

```bash
sudo install -m 755 fishtank-backup-upload /usr/local/sbin/ && sudo install -m 644 fishtank-backup.service fishtank-backup.timer /etc/systemd/system/
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now fishtank-backup.timer && sudo systemctl start fishtank-backup.service
```

Then delete every other copy of `key.json`.
