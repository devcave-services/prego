#!/bin/sh
# Sem argumentos: aplica as migrations e serve a API.
# Com argumentos: corre só esse comando (ex.: `user:admin eu@exemplo.com`).
set -e

if [ "$#" -gt 0 ]; then
    exec martellus-api "$@"
fi

martellus-api migrate --force

# A fila envia os e-mails. Corre aqui para não precisar de outro serviço; se cair, volta.
while :; do
    martellus-api queue:work --max-time=3600 || true
    sleep 5
done &

exec martellus-api
