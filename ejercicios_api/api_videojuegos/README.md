# Calendario de videojuegos PS5

API Flask independiente para consultar un catálogo de juegos de PS5 (sin juegos de PS VR2).
Los datos están archivados por año en CSV (comprimidos cuando corresponde) y la
API genera JSON bajo demanda. Al iniciar el servidor, el catálogo se carga una
vez en memoria para evitar releer los CSV en cada petición. Reinicia el proceso
para que recoja cambios posteriores en los archivos de datos.

## Ejecutar

Requiere Python 3.10 o posterior.

```bash
python -m pip install -r requirements.txt
python app.py
```

Abre <http://127.0.0.1:5000/> para el diseño original o
<http://127.0.0.1:5000/modo-oscuro> para la alternativa en modo oscuro. Ambas
pantallas usan el mismo catálogo y los mismos endpoints de la API.
La instalación solo incluye dependencias necesarias para servir esta API.

El análisis de clientes está en `/clientes` y requiere contraseña. Define el
mismo valor privado para `CLIENTES_PASSWORD` tanto en el servidor de videojuegos
como en el servicio `api-clientes`, y configura `FLASK_SECRET_KEY` con un secreto aleatorio en el
servidor web. El blueprint raíz de Render marca estas variables como manuales
para que no queden guardadas en el repositorio. En local, inicia la API de
clientes desde la raíz del repositorio con
`PORT=5001 python ejercicios_api/06_filtros/app.py` con la variable
`CLIENTES_PASSWORD` configurada; inicia el servidor web con esa misma variable,
`API_CLIENTES_HOST=127.0.0.1:5001` y una `FLASK_SECRET_KEY` aleatoria.

## Desplegar en Render

La configuración raíz `render.yaml` establece `ejercicios_api/api_videojuegos`
como `rootDir`, instala solo las dependencias de esta API y comprueba el servicio
en `/api/anios`. Si configuras el servicio manualmente en Render:

- **Root Directory:** `ejercicios_api/api_videojuegos`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:**

```bash
gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120
```

Gunicorn sirve la aplicación Flask `app` definida en `app.py`. El proceso usa
el puerto que Render proporciona por la variable `PORT`.

## Consultas

- `GET /api/anios`: años disponibles.
- `GET /api/videojuegos?anio=2026`: catálogo de un año.
- `GET /api/videojuegos?anio=2026&q=stray&categoria=Accion&mes=07`: búsqueda y filtros.
- `GET /api/categorias?anio=2026`: categorías disponibles de un año.
- `GET /api/videojuegos/<id>`: ficha JSON.
- `GET /imagenes/<id>`: imagen de alta resolución o una ilustración identificada
  cuando no se dispone de arte original.
- `GET /videojuegos.csv?anio=2026`: descargar el archivo anual.
- `GET /api/descubrir`: colecciones para descubrir juegos.
- `GET /api/descubrir/<coleccion>?genero=rol&anio=2024&limite=20`: juegos de una colección, ya ordenados.
- `GET /api/generos`: géneros unificados con su número de juegos.
- `GET /api/videojuegos?anio=todos&q=resident`: buscar en todos los años (sin `anio`, una búsqueda con `q` también recorre todo el catálogo).
- `GET /api/videojuegos/<id>/similares?limite=6`: juegos parecidos (misma saga, géneros, estudio y nota).
- `GET /api/videojuegos?anio=2024&genero=rol&nota_min=85&orden=nota`: filtrar por género unificado y nota mínima de Metacritic, y ordenar por `fecha`, `nota` o `titulo`.
- `GET /api/docs`: documentación interactiva de la API (con botón «Probar aquí» en cada ejemplo).
- `GET /api/openapi.json`: la misma documentación en formato OpenAPI 3.1 (Postman, Insomnia, Swagger).

Las imágenes originales se obtienen de páginas oficiales o fichas públicas. Las
miniaturas de Metacritic se resuelven a la imagen original en vez de usar la
versión de 96 × 144 píxeles. La ilustración de sustitución no pretende ser una
portada real. Las puntuaciones solo se muestran cuando hay una fuente guardada.
La media normaliza las notas disponibles a una escala común de 0 a 10; se
presenta como orientativa porque las fuentes pueden usar criterios diferentes.

## Descubrir juegos

Además de buscar por título, la web ofrece colecciones para encontrar juegos:

| Colección | Criterio |
|---|---|
| `mejor-valorados` | Nota de críticos de Metacritic |
| `mas-descargados` | Top 20 anual de la PlayStation Store en Europa (PlayStation Blog, 2023-2025) |
| `goty` | Ganadores de Juego del año en The Game Awards (2020-2025) |
| `mas-esperados` | Seguidores en releases.com de los próximos juegos de PS5 |
| `proximos` | Fecha de salida posterior a hoy |
| `recientes` | Publicados en los últimos 90 días |
| `expansiones-dlc` | Expansiones y DLC destacados, enlazados a su juego base |
| `resenas-usuarios` | Nota de usuarios de Metacritic (aún con pocos datos) |

Todas admiten `genero` (ver `/api/generos`), `anio` y `limite` (1-200). Las
categorías de Wikipedia se agrupan en 16 géneros en español (Acción, Rol,
Shooter, Terror...). Las listas curadas están en `data/colecciones/` como CSV
con la fuente de cada dato; los juegos que citan y no están en el catálogo
reciben una ficha mínima para poder abrirlos igualmente.

### Resúmenes

Los CSV importados de Wikipedia casi nunca traen resumen. Los resúmenes redactados
a mano (en español y sin destripes) están en `data/resumenes.csv` (`id,resumen`) y
se aplican al cargar el catálogo, solo cuando el CSV del año no trae resumen.
Así una nueva importación no los borra. Para añadir uno, basta con una línea nueva.

## Panel de KPI (`/panel`)

Panel privado con el uso de la web: visitantes, visitas, % de visitantes que
interactúan, acciones por visitante, tiempo en la web, fichas abiertas, embudo de
interacción, funciones más usadas, juegos más vistos, qué se busca, colecciones y
filtros más usados, endpoints probados en `/api/docs`, origen, dispositivo y hora.
Compara cada KPI con el periodo anterior (7, 30, 90 o 365 días) y permite
exportar los eventos en CSV.

- **Privacidad:** sin cookies ni almacenamiento en el navegador. Cada visitante se
  identifica con un hash de IP + navegador que cambia cada día; no se guardan IP.
  Los bots y las visitas del administrador con la sesión abierta no cuentan.
- **Datos:** `POST /api/eventos` (lo llama el front con `navigator.sendBeacon`).
  Se guardan en Postgres si existe `DATABASE_URL` (en producción, Neon) y si no, en
  `data/analitica.sqlite3`. Los eventos de más de 400 días se borran solos.
- **Variables de entorno:** `DATABASE_URL` (cadena de conexión de Neon) y
  `PANEL_PASSWORD` (si falta, se usa `CLIENTES_PASSWORD`).

## Actualizar el catálogo

```bash
python importar_catalogo.py
```

El importador consulta la lista pública de PS5 de Wikipedia y conserva los juegos
añadidos a mano. Si Wikipedia cambia la fecha de un juego (un retraso o una fecha
anunciada), la nueva fecha sustituye a la guardada, salvo que esa fecha se revisara
a mano en otra fuente. Las notas, resúmenes y portadas que ya había se conservan.

**Actualización automática:** la tarea de GitHub Actions
`.github/workflows/actualizar-catalogo.yml` ejecuta el importador los días 1 y 15
de cada mes. Si hay juegos nuevos o fechas cambiadas y los tests pasan, guarda los
cambios en `main` y Render publica la web actualizada. El resumen de cada ejecución
(juegos nuevos y fechas cambiadas) aparece en la pestaña *Actions* de GitHub. También
se puede lanzar a mano desde *Actions → Actualizar catálogo → Run workflow*.

Los datos del catálogo combinan la
[lista de juegos de PS5 de Wikipedia](https://en.wikipedia.org/wiki/List_of_PlayStation_5_games),
los juegos de la [categoría de PS5 de Wikipedia](https://en.wikipedia.org/wiki/Category:PlayStation_5_games)
que faltaban (con fecha de PS5, desarrollador y género de Wikidata) y fichas
revisadas a mano. Los juegos exclusivos de realidad virtual (PS VR2) no se
incluyen; los juegos normales con modo VR opcional, como Gran Turismo 7, se
mantienen como PS5. Si redistribuyes los datos, respeta la licencia CC BY-SA
de Wikipedia y atribuye las fuentes.

## Portadas

Cada juego guarda en el CSV la URL de su portada oficial. Se eligió la mejor
versión disponible de cada una, comprobando que el nombre coincide con el juego:

1. Arte vertical 2:3 de **Steam** (600×900) o de la **PlayStation Store**
   (portada vertical o, si no existe, el arte cuadrado oficial).
2. Las imágenes que ya tenía el catálogo (3DJuegos, PlayStation, Metacritic)
   cuando tienen buena resolución.
3. La portada del artículo de **Wikipedia** como último recurso.

En la ficha todas se muestran en el mismo marco vertical 2:3: las verticales
lo llenan y las cuadradas o apaisadas se ven enteras sobre un fondo
desenfocado de la propia imagen. Los pocos juegos sin arte oficial localizable
muestran una portada ilustrativa generada (colores propios, título, género y
año) marcada como tal. Las portadas siguen siendo propiedad de sus editores: se
muestran solo para identificar cada juego en un proyecto universitario sin
fines lucrativos, enlazando siempre a la fuente.

## Pruebas

```bash
python -m unittest discover -s tests -v
```
