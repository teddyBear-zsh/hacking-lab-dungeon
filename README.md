# Monedas infinitas: sandbox

> ⚠️ **ESTA APLICACIÓN ES INTENCIONALMENTE VULNERABLE.**
> Es de uso exclusivo para este workshop sobre fallos de lógica de negocio. No la uses como base de un proyecto real ni la despliegues con datos reales. Prueba las técnicas **solo aquí**, nunca en sistemas sin autorización explícita.

Backend de un juego pequeño (tienda, huerto, peleas y recompensa diaria). El estado vive en memoria: al reiniciar el servidor se borra todo.

## Cómo correrlo

Requiere Node.js 24 LTS o superior.

```bash
npm install
npm run start:vulnerable   # modo por defecto
npm run start:secure       # versión corregida
npm test
```

Abre <http://127.0.0.1:3000>.

## API (JSON)

La sesión viaja en una cookie. `/api/state` incluye `prizeWon`: pasa a `true` al comprar `prize` con cantidad positiva y solo vuelve a `false` con `/api/reset` o una sesión nueva. Con `curl`, usa `-c cookies.txt -b cookies.txt`. Los `plotId` van de 0 a 3. `/api/state` también da `dailyRewardReadyAt` y `fightReadyAt`, y `/api/shop` da `fightReward`. `/api/fight` exige esperar `FIGHT_COOLDOWN_SECONDS` entre peleas en **ambos** modos (antes de tiempo responde `409` con `{"error": "..."}`); no es uno de los fallos del workshop.

| Método | Ruta | Body |
|--------|------|------|
| GET | `/api/state` | |
| GET | `/api/shop` | |
| POST | `/api/reset` | |
| POST | `/api/buy` | `{"itemId": "potion", "quantity": 1}` |
| POST | `/api/sell` | `{"quantity": 1}` (solo cosechas) |
| POST | `/api/plant` | `{"plotId": 0}` (consume una `seed`) |
| POST | `/api/harvest` | `{"plotId": 0}` |
| POST | `/api/fight` | `{"goldEarned": 10}` |
| POST | `/api/daily-reward` | |
| GET | `/health` | |

```bash
curl -c cookies.txt -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"itemId":"potion","quantity":1}' http://127.0.0.1:3000/api/buy
```

## Variables de entorno

| Variable | Default | Descripción |
|----------|---------|-------------|
| `APP_MODE` | `vulnerable` | `vulnerable` o `secure`. Otro valor impide arrancar. |
| `PORT` | `3000` | Puerto. |
| `HOST` | `127.0.0.1` | Interfaz de escucha. |
| `NODE_ENV` | | Con `production`, la cookie lleva `Secure` (requiere HTTPS). |
| `TRUST_PROXY` | `loopback` | Proxies de confianza o número de saltos, p. ej. `1` ([formato de Express](https://expressjs.com/en/guide/behind-proxies.html)). Evita `true`: permite falsificar la IP. |
| `STARTING_GOLD` | `100` | Oro inicial. |
| `CROP_SELL_PRICE` | `12` | Precio de venta de una cosecha. |
| `FIGHT_REWARD` | `10` | Recompensa por pelea. |
| `DAILY_REWARD` | `25` | Recompensa diaria. |
| `PLOT_COUNT` | `4` | Número de parcelas. |
| `GROWTH_SECONDS` | `60` | Tiempo de crecimiento. |
| `DAILY_REWARD_COOLDOWN_SECONDS` | `86400` | Espera entre recompensas diarias. |
| `FIGHT_COOLDOWN_SECONDS` | `30` | Espera entre peleas, aplicada en ambos modos. `0` la desactiva. |
| `MAX_SESSIONS` | `5000` | Al llenarse se descarta la sesión usada hace más tiempo. |
| `SESSION_IDLE_SECONDS` | `14400` | Inactividad antes de expirar una sesión. |
| `SESSION_RATE_LIMIT` | `120` | Peticiones por minuto por sesión. |
| `IP_RATE_LIMIT` | `6000` | Peticiones por minuto por IP (holgado: el wifi comparte IP). |

Cada artículo (`POTION`, `SEED`, `SWORD`, `PRIZE`) acepta `<ITEM>_PRICE`, `<ITEM>_STOCK` y `<ITEM>_MAX_PER_PURCHASE`.

| Artículo | Precio | Stock | Máx. por compra |
|----------|--------|-------|-----------------|
| potion | 10 | 20 | 5 |
| seed | 5 | 20 | 5 |
| sword | 50 | 3 | 1 |
| prize (único) | 500 | 3 | 1 |

El oro, el inventario y el stock son por jugador.

## Detrás de Caddy

Con Caddy en la misma máquina:

```
tu-dominio.example {
    reverse_proxy 127.0.0.1:3000
}
```

Arranca con `NODE_ENV=production`. Si Caddy corre en otra máquina o contenedor, ajusta `HOST` y `TRUST_PROXY`.

## Alternativa: Render

Define `HOST=0.0.0.0`, `NODE_ENV=production` y `TRUST_PROXY=1`. Verifica el número de saltos en el despliegue real.
