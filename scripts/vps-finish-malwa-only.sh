#!/bin/bash
docker exec shared-edge sh -c 'grep mt-crm /etc/caddy/Caddyfile || echo NO_mt-crm_in_container'
chown -R www-data:www-data /var/www/mt-crm-web
grep assets/ /var/www/mt-crm-web/index.html
# ensure host Caddyfile is mounted - if container still has old, copy + reload
if docker exec shared-edge grep -q mt-crm-api /etc/caddy/Caddyfile 2>/dev/null; then
  docker cp /docker/shared-edge/Caddyfile shared-edge:/etc/caddy/Caddyfile
  docker exec shared-edge caddy reload --config /etc/caddy/Caddyfile
  echo COPIED_AND_RELOADED
fi
