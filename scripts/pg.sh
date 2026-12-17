#!/usr/bin/env bash
# Manage the local Termux PostgreSQL cluster used for Forma development.
# Usage: scripts/pg.sh start|stop|status|logs
set -euo pipefail
PGROOT="${FORMA_PGROOT:-$HOME/.local/share/forma-pg}"
DBDIR="$PGROOT/data"
LOG="$PGROOT/server.log"
PORT="${FORMA_PGPORT:-5432}"

case "${1:-status}" in
  start)
    if pg_ctl -D "$DBDIR" status >/dev/null 2>&1; then
      echo "Postgres already running on port $PORT"
    else
      pg_ctl -D "$DBDIR" -l "$LOG" -o "-p $PORT -k $PGROOT -c listen_addresses=127.0.0.1" start
    fi
    ;;
  stop)
    pg_ctl -D "$DBDIR" stop -m fast
    ;;
  status)
    pg_ctl -D "$DBDIR" status
    ;;
  logs)
    tail -n 50 "$LOG"
    ;;
  *)
    echo "Usage: $0 start|stop|status|logs" >&2
    exit 1
    ;;
esac
