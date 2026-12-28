# Backup Automático e Restauração — Câmara Digital SaaS (VPS Hostinger)

Guia operacional para ativar, testar e restaurar backups diários do banco **PostgreSQL** (`camara-postgres`) e dos arquivos enviados no volume persistente **`camara_uploads_prod`** (`/app/uploads`).

## 1. Estrutura gerada na VPS
- `/opt/camara-backups/daily/` — últimos **14 backups diários** (`pg-YYYYMMDD-HHMMSS.dump`, `uploads-YYYYMMDD-HHMMSS.tar.gz` e respectivos `.sha256`).
- `/opt/camara-backups/weekly/` — últimos **4 backups semanais** (gerados automaticamente aos domingos).
- `/var/log/camara-backup.log` — histórico de execução, validação e envio externo.

## 2. Ativação do Backup Diário às 03:00
Na VPS, dentro de `/opt/camara-digital-saas`:

```bash
bash infra/backup/install-cron.sh
```

Esse comando é idempotente: ajusta permissões executáveis nos scripts, cria `/opt/camara-backups/` e instala no `crontab` do `root` a execução diária às `03:00`.

## 3. Teste Manual Imediato
Execute o primeiro backup manualmente e confira o log:

```bash
/opt/camara-digital-saas/infra/backup/backup.sh
tail -n 30 /var/log/camara-backup.log
ls -lh /opt/camara-backups/daily/
```

## 4. Envio Opcional para Nuvem Externa (`rclone`)
Para copiar os backups automaticamente para Google Drive, Cloudflare R2 ou Amazon S3:

1. Instale e configure o `rclone` na VPS (`rclone config`).
2. Adicione no arquivo `/opt/camara-digital-saas/.env`:
   ```env
   RCLONE_REMOTE="gdrive:camara-backups"
   ```
3. Quando `RCLONE_REMOTE` estiver preenchido, o `backup.sh` sincroniza `/opt/camara-backups` ao final de cada backup validado (nunca envia em caso de falha).

## 5. Restauração Segura (Disaster Recovery)
O script `restore.sh` valida os arquivos `.sha256`, testa a integridade do dump e do `.tar.gz` antes de parar o `camara-web`, exige confirmação digitando `RESTAURAR` e restabelece as permissões `1001:1001` (`nextjs:nodejs`) nos uploads:

```bash
bash /opt/camara-digital-saas/infra/backup/restore.sh \
  /opt/camara-backups/daily/pg-YYYYMMDD-HHMMSS.dump \
  /opt/camara-backups/daily/uploads-YYYYMMDD-HHMMSS.tar.gz
```
