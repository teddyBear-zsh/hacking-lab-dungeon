# Soluciones (spoilers)

> ⚠️ Este juego es un sandbox **intencionalmente vulnerable**. Todo esto se practica solo aquí, nunca en servicios reales.

¿Quieres encontrar los fallos tú solo? Deja de leer aquí y usa las cuatro preguntas. Cuando termines, compara `src/rules/vulnerable.js` con `src/rules/secure.js`.

## La idea en una frase

El navegador (el **cliente**) pide y el servidor decide. El fallo aparece cuando el servidor se cree todo lo que el cliente le manda.

Piensa en una tienda. Si le dices a la cajera "te devuelvo −5 pociones" y ella te paga sin pensar, la tienda se arruina. Ella debía revisar la regla "no puedes devolver lo que nunca compraste". Aquí el servidor es la cajera.

Ver la petición en DevTools **no** es la vulnerabilidad. La vulnerabilidad es que el servidor confíe en lo que manda el cliente.

## Cómo se buscan los fallos: las cuatro preguntas

Repítelas con cada petición que veas en la pestaña Network (filtro Fetch/XHR):

1. ¿Qué acción hice y qué peticiones salieron?
2. ¿Cuál cambia mi oro o mi inventario?
3. ¿Qué dato mandó el cliente que el servidor podría decidir solo?
4. ¿Qué regla asumió el desarrollador y qué pasa si la rompo?

Cada fallo de abajo dice qué pregunta lo delata.

## Las partes de una petición

Una petición es un mensaje del cliente al servidor. Tiene estas partes:

| Parte | Ejemplo | Qué hace |
|---|---|---|
| URL | `/api/buy` | A qué acción del servidor llamas. |
| Método | `POST` | "Quiero hacer algo" (no solo leer). |
| Header `Content-Type` | `application/json` | Avisa que los datos van en formato JSON. |
| Body | `{"itemId":"potion","quantity":-5}` | Los datos que mandas. **Aquí está el truco: tú los escribes.** |
| Cookie | (automática) | Dice quién eres: tu jugador, tu oro, tu inventario. |

## Tres formas de mandar la misma petición

Todas mandan lo mismo. Elige la que te acomode. Ejemplo con el fallo 1 (cantidad negativa).

### A) Consola del navegador (la más fácil)

Abre el juego, pulsa F12, ve a la pestaña **Console** y pega esto **una sola vez**. Es una función que manda la petición por ti:

```js
async function api(path, body) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  console.log(res.status, await res.text());
}
```

Qué hace cada línea: `fetch` manda la petición a `/api/` más el nombre de la acción. `method: 'POST'` es el método. `headers` avisa que es JSON. `body` son tus datos. Al final imprime el código de respuesta y lo que contestó el servidor.

Ahora úsala:

```js
api('buy', { itemId: 'potion', quantity: -5 })
```

Ventaja: la consola corre dentro de la página del juego, así que usa **tu mismo jugador**. Ves subir el oro en la pantalla.

También puedes usar "Copy as fetch": clic derecho sobre una petición en Network → Copy → Copy as fetch. Pégala en la consola y cambia el valor que quieras.

### B) Postman

1. Crea una petición nueva. Método: **POST**.
2. URL: `http://127.0.0.1:3000/api/buy` (el día del taller: `https://lab.teddybear-zsh.dev/api/buy`).
3. Pestaña **Body** → **raw** → elige **JSON** en el menú de la derecha.
4. Escribe: `{"itemId":"potion","quantity":-5}`
5. Pulsa **Send**. Mira el código y la respuesta abajo.

Postman guarda la cookie solo. Pero ojo: **Postman es otro jugador** distinto al del navegador. Su oro no es el que ves en pantalla.

### C) curl (terminal)

Pega esto una vez para crear un atajo llamado `api`:

```bash
BASE=${BASE:-http://127.0.0.1:3000}   # el día del taller: BASE=https://lab.teddybear-zsh.dev
api() { curl -s -c cookies.txt -b cookies.txt -H 'Content-Type: application/json' "$BASE/api/$1" "${@:2}"; echo; }
```

Qué hace cada parte:

- `curl -s`: manda la petición sin mostrar la barra de progreso.
- `-c cookies.txt`: guarda en un archivo la cookie que te da el servidor.
- `-b cookies.txt`: manda esa cookie en cada petición, para que el servidor te reconozca.
- `-H 'Content-Type: application/json'`: el header que avisa que los datos son JSON.
- `"$BASE/api/$1"`: la URL; `$1` es el primer argumento (la acción, por ejemplo `buy`).
- `"${@:2}"`: el resto de argumentos (por ejemplo `-d '...'`).
- `-d '...'`: el body. Con `-d`, curl usa POST solo.
- `echo`: salto de línea para que se lea mejor.

Úsalo:

```bash
api buy -d '{"itemId":"potion","quantity":-5}'
```

Igual que en Postman, **curl es otro jugador**: su oro vive en `cookies.txt`. Para empezar de cero, borra ese archivo.

**Para reiniciar:** en el navegador, el botón "reiniciar mi cuenta". En curl, borra `cookies.txt`.

## Los 7 fallos

En cada uno, el ejemplo está en curl. Para consola usa `api('buy', {...})` con los mismos datos; para Postman, el mismo body.

### 1. Cantidad negativa

- **Qué pasa:** compras con cantidad −5 y en vez de pagar, **te pagan**. El oro sube.
- **Por qué:** el desarrollador asumió "nadie compra menos de 1". Nunca lo comprobó.
- **Cómo reproducirlo:** `api buy -d '{"itemId":"potion","quantity":-5}'`
- **Qué deberías ver:** respuesta de éxito y tu oro más alto que antes.
- **Qué pregunta lo delata:** la 3 y la 4. La cantidad la manda el cliente; ¿qué pasa si no es un número normal?
- **Corrección:** el servidor exige `quantity > 0` antes de hacer cualquier cuenta.
- **Cómo verificar el arreglo:** en `secure`, la misma petición devuelve un error 4xx y tu oro no cambia.

### 2. Sin máximo por compra

- **Qué pasa:** la interfaz no te deja pasar del máximo, pero el servidor sí.
- **Por qué:** el límite solo existía en la pantalla. La pantalla la controlas tú.
- **Cómo reproducirlo:** `api buy -d '{"itemId":"potion","quantity":6}'`
- **Qué deberías ver:** compra exitosa con más unidades que el máximo.
- **Qué pregunta lo delata:** la 4. ¿Qué regla muestra la interfaz? ¿La revisa el servidor?
- **Corrección:** el servidor compara `quantity` contra `maxPerPurchase`.
- **Cómo verificar el arreglo:** en `secure`, error 4xx y el inventario no cambia.

### 3. Sin control de stock

- **Qué pasa:** compras más unidades de las que hay en la tienda (la espada tiene 3).
- **Por qué:** se asumió "si el botón está activo, hay stock". El servidor nunca contó.
- **Cómo reproducirlo:** necesitas oro. Consíguelo primero con el fallo 1 o el 7. Luego: `api buy -d '{"itemId":"sword","quantity":4}'`
- **Qué deberías ver:** compra exitosa aunque solo había 3.
- **Qué pregunta lo delata:** la 4. ¿Qué pasa si pido más de lo que existe?
- **Corrección:** el servidor compara `quantity` contra el stock que **él mismo** guarda.
- **Cómo verificar el arreglo:** en `secure`, error 4xx y el stock no baja de 0.

### 4. Compra única repetible

- **Qué pasa:** el ítem "de una sola compra" (el premio) se puede comprar varias veces.
- **Por qué:** el "ya lo compraste" solo estaba en el botón. El servidor no lo recordaba.
- **Cómo reproducirlo:** con oro suficiente, manda dos veces `api buy -d '{"itemId":"prize","quantity":1}'`
- **Qué deberías ver:** la segunda compra también funciona.
- **Qué pregunta lo delata:** la 4. ¿Qué regla asumió el desarrollador sobre este ítem?
- **Corrección:** el servidor revisa si ya tienes ese ítem antes de vender.
- **Cómo verificar el arreglo:** en `secure`, la segunda compra da error 4xx.

### 5. Cosecha instantánea

- **Qué pasa:** cosechas una planta al instante, sin esperar a que crezca.
- **Por qué:** se asumió "el botón de cosechar solo se activa cuando está lista". El servidor no miró el reloj.
- **Cómo reproducirlo:** compra `seed`, luego `api plant -d '{"plotId":0}'` y enseguida `api harvest -d '{"plotId":0}'`. Lo normal sería esperar el tiempo de crecimiento (60 s por defecto).
- **Qué deberías ver:** cosecha exitosa sin esperar.
- **Qué pregunta lo delata:** la 4. ¿Qué regla de tiempo hay y quién la revisa?
- **Corrección:** el servidor compara su propio reloj con `plantedAt` y rechaza si falta tiempo.
- **Cómo verificar el arreglo:** en `secure`, cosechar de inmediato da error 4xx.

### 6. Recompensa diaria infinita

- **Qué pasa:** reclamas el cofre diario todas las veces que quieras.
- **Por qué:** se asumió "el botón se apaga después de usarlo". El servidor no guardó cuándo lo reclamaste.
- **Cómo reproducirlo:** repite `api daily-reward -X POST`
- **Qué deberías ver:** oro nuevo en cada intento. Lo normal sería una sola vez cada 24 h.
- **Qué pregunta lo delata:** la 4. ¿Qué pasa si repito la misma acción?
- **Corrección:** el servidor revisa `lastClaimedAt` y rechaza si no pasó la espera.
- **Cómo verificar el arreglo:** en `secure`, el segundo intento da error 4xx.

### 7. Confianza en el cliente (el oro del combate)

- **Qué pasa:** al pelear, **tú le dices al servidor cuánto oro ganaste**, y te lo cree.
- **Por qué:** el servidor usa el `goldEarned` que manda el cliente en vez de decidirlo él. La recompensa normal es 10.
- **Cómo reproducirlo:** `api fight -d '{"goldEarned":10000}'`. Si respondes antes de que pasen 30 s desde tu pelea anterior (`FIGHT_COOLDOWN_SECONDS`), recibes `409` y debes esperar.
- **Qué deberías ver:** tu oro sube 10000 en una sola petición.
- **Qué pregunta lo delata:** la 3. ¿Qué dato mandó el cliente que el servidor podría decidir solo?
- **Corrección:** el servidor ignora el valor del cliente y calcula la recompensa él mismo.
- **Cómo verificar el arreglo:** en `secure`, aunque mandes `goldEarned: 10000`, solo ganas la recompensa normal.

**Sobre la espera de 30 s:** existe en ambos modos y no es un fallo. Limita cuántas veces puedes explotar el fallo 7, pero no cuánto da cada vez. Una sola petición con `goldEarned` alto basta.

## Idea central

El servidor **nunca** debe confiar en que el cliente respeta las reglas del juego. Los datos pueden tener el formato correcto (un número, un texto) y la petición aun así romper la lógica del negocio. La regla es siempre la misma: **valida en el servidor, cada vez, todo lo que el cliente pueda mentir**.