#!/bin/sh
# Sem argumentos: aplica as migrations e serve a API.
# Com argumentos: corre só esse comando (ex.: `user:admin eu@exemplo.com`).
set -e

if [ "$#" -gt 0 ]; then
    exec prego-api "$@"
fi

prego-api migrate --force
exec prego-api
