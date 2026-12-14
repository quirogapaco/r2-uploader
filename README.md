# CORDOVA ARQUITECTOS — Cargador de Medios a Cloudflare R2

Documentación técnica del script [`upload.mjs`](upload.mjs) para la optimización y carga automatizada de fotografías de proyectos hacia **Cloudflare R2**.

---

## 1. Propósito del script

[`upload.mjs`](upload.mjs) automatiza la migración y optimización de fotografías de proyectos de **CORDOVA ARQUITECTOS** desde carpetas locales (descargadas de Google Drive) hacia un bucket de **Cloudflare R2**.

Además de subir las imágenes ya optimizadas en formato WebP, el script genera el archivo [`r2-manifest.json`](r2-manifest.json) en la raíz del proyecto con todas las rutas relativas normalizadas, listo para mapear los archivos JSON de `src/content/projects/` en Astro.

---

## 2. Qué hace paso a paso (Cómo funciona internamente)

### A. Lectura inteligente de carpetas (`2.Proyectos`)

El script lee la carpeta raíz definida en `SOURCE_DIR` (`./2.Proyectos`) y recorre únicamente las tres categorías configuradas en `CATEGORY_MAP`:

| Carpeta local | Categoría en R2 | Niveles de recorrido | Comportamiento |
| :--- | :--- | :--- | :--- |
| `1_Residencial` | `residencial` | 2 niveles (`Categoría → Ciudad → Proyecto`) | Aplana la ruta en R2 eliminando el nivel de ciudad; la ciudad se guarda en `locationHint` del manifiesto (sin prefijo numérico), no en la URL. |
| `2_Comercial` | `comercial` | 1 nivel (`Categoría → Proyecto`) | Toma directamente cada subcarpeta de proyecto. |
| `3_Industrial` | `industrial` | 1 nivel (`Categoría → Proyecto`) | Toma directamente cada subcarpeta de proyecto. |

- **Filtrado de archivos:** Solo procesa imágenes con extensión `.jpg`, `.jpeg`, `.png` o `.webp` (insensible a mayúsculas/minúsculas). Cualquier otro archivo (como `Info.docx`, PDFs o archivos ocultos) es ignorado.
- **Carpetas vacías:** Si una carpeta de proyecto no contiene imágenes válidas, el script la omite automáticamente con un aviso en consola (`⚠️ Omitido (sin imágenes)`).

### B. Normalización y ordenamiento

1. **Limpieza de nombres (`slugify`):**
   - Elimina prefijos como `Copia de ` (insensible a mayúsculas).
   - Elimina prefijos numéricos iniciales (ej. `1_`, `02-`, `3. `).
   - Normaliza caracteres Unicode para quitar tildes/diacríticos y reemplaza `ñ`/`Ñ` por `n`.
   - Convierte el texto a `kebab-case` en minúsculas (solo letras `a-z`, números `0-9` y guiones `-`).
2. **Ordenamiento numérico (`extractOrderNumber`):**
   - Extrae el número inicial del nombre del archivo (ignorando `Copia de `) para ordenar **numéricamente** y no alfabéticamente (por ejemplo, `2_Sala.jpg` queda antes que `10_Cocina.jpg`).
   - Los archivos sin número inicial reciben prioridad `9999` y quedan al final.
3. **Renombrado secuencial y portada:**
   - Cada imagen recibe un prefijo de dos dígitos según su posición final: `01-<nombre>.webp`, `02-<nombre>.webp`, etc. (si el nombre queda vacío tras limpiar, se usa `foto`).
   - La primera imagen (`01-...`) siempre se asigna como portada (`coverImage`).

### C. Optimización de imágenes (`sharp`)

Cada fotografía se procesa en memoria antes de subirla:

- **Orientación EXIF:** `.rotate()` aplica la rotación correcta según los metadatos EXIF antes de descartar metadatos.
- **Redimensionamiento:** Máximo `1920px` de ancho manteniendo la relación de aspecto y sin agrandar imágenes más pequeñas (`withoutEnlargement: true`).
- **Compresión:** Conversión a **WebP** con calidad `82%` y eliminación de metadatos innecesarios.

### D. Subida a Cloudflare R2 (`@aws-sdk/client-s3`)

- Se conecta a la API S3 compatible de Cloudflare R2 (`https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, `region: 'auto'`).
- Sube cada buffer con `PutObjectCommand` usando:
  - `ContentType: 'image/webp'`
  - `CacheControl: 'public, max-age=31536000, immutable'` (1 año de caché en navegador y CDN).
- **Estructura final de claves (`Key`) en R2:**

```text
proyectos/<categoria>/<slug>/<NN>-<nombre>.webp
```

Ejemplo real: `proyectos/residencial/casa-entre-lagos/01-vistalago2.webp`.

### E. Generación de `r2-manifest.json`

Al finalizar, el script escribe [`r2-manifest.json`](r2-manifest.json) con el listado de todos los proyectos procesados:

```json
[
  {
    "slug": "casa-entre-lagos",
    "originalFolder": "2_Casa Entre Lagos",
    "category": "residencial",
    "locationHint": "Samborondón",
    "coverImage": "proyectos/residencial/casa-entre-lagos/01-vistalago2.webp",
    "gallery": [
      "proyectos/residencial/casa-entre-lagos/01-vistalago2.webp",
      "proyectos/residencial/casa-entre-lagos/02-frontal.webp",
      "proyectos/residencial/casa-entre-lagos/03-banomaster.webp"
    ]
  }
]
```

---

## 3. Requisitos previos y configuración (`.env`)

### Requisitos

- **Node.js:** versión `18.17` o superior (recomendado **Node.js 20 LTS** o superior) para compatibilidad completa con `sharp` y módulos ES (`.mjs`).
- **Dependencias:** definidas en [`package.json`](package.json) (`@aws-sdk/client-s3`, `dotenv`, `sharp`).

Instala las dependencias ejecutando en la raíz del proyecto:

```bash
npm install
```

### Variables de entorno (`.env`)

Crea un archivo `.env` en la raíz del proyecto (junto a `upload.mjs`) con las credenciales de tu bucket de Cloudflare R2:

```env
R2_ACCOUNT_ID=tu_account_id_de_cloudflare
R2_ACCESS_KEY_ID=tu_access_key_id_de_r2
R2_SECRET_ACCESS_KEY=tu_secret_access_key_de_r2
R2_BUCKET_NAME=nombre-de-tu-bucket
```

> **Nota de seguridad:** Nunca subas el archivo `.env` ni la carpeta pesada `2.Proyectos/` al repositorio. Verifica que ambos (junto con `node_modules/`) figuren en `.gitignore`.

---

## 4. Cómo ejecutarlo

### Estructura de carpetas esperada

Antes de correr el script, asegúrate de que la carpeta `2.Proyectos` exista en la raíz del proyecto con la siguiente jerarquía:

```text
cordova-r2-uploader/
├── .env
├── .gitignore
├── package.json
├── upload.mjs
└── 2.Proyectos/
    ├── 1_Residencial/
    │   └── 1_Samborondón/
    │       ├── 1_Casa VS/
    │       │   ├── 1_Fachada frontal.jpg
    │       │   ├── 2_Frontal 2.jpg
    │       │   └── Info.docx          (ignorado)
    │       └── 2_Casa Entre Lagos/
    │           └── ...
    ├── 2_Comercial/
    │   └── 1_Nombre Proyecto/
    │       └── ...
    └── 3_Industrial/
        └── 1_Nombre Proyecto/
            └── ...
```

### Comando de ejecución

```bash
node upload.mjs
```

El script mostrará en consola el progreso por proyecto, el peso final en KB de cada WebP subido y confirmará al terminar la ruta donde se generó `r2-manifest.json`.

---

## 5. Cómo agregar un nuevo proyecto o actualizar fotos

1. **Ubica o crea la carpeta del proyecto** dentro de `2.Proyectos/` en la categoría que corresponda (`1_Residencial/<Ciudad>/`, `2_Comercial/` o `3_Industrial/`).
2. **Numera las fotografías** en el orden en que deben aparecer en la galería. Asegúrate de que la foto de portada comience con `1_` (o el número más bajo), ya que la primera imagen procesada (`01-...`) será siempre `coverImage`.
3. **Ejecuta el script:**
   ```bash
   node upload.mjs
   ```
4. **Actualiza el proyecto en Astro:** abre [`r2-manifest.json`](r2-manifest.json), busca el objeto del proyecto por su `slug` y copia los campos `coverImage` y `gallery` en el archivo correspondiente `src/content/projects/<slug>.json`.

### Comportamiento ante re-ejecuciones

- Volver a ejecutar `node upload.mjs` **no duplica** archivos en R2: si una foto mantiene el mismo índice y nombre normalizado, simplemente sobrescribe la misma ruta (`Key`) en el bucket.
- Si agregas, eliminas o reordenas fotos de un proyecto ya subido y cambian los prefijos (`01-`, `02-`, ...) o nombres, las rutas anteriores quedarán como archivos huérfanos en R2, pero **no afectan a la web** porque Astro consume únicamente las rutas declaradas en `src/content/projects/<slug>.json`.

---

## 6. Solución de problemas comunes (Troubleshooting)

| Síntoma / Error | Causa probable | Solución |
| :--- | :--- | :--- |
| `Error: ENOENT: no such file or directory, scandir '.../2.Proyectos'` | La carpeta no se llama exactamente `2.Proyectos` (por ejemplo, tiene un espacio como `2. Proyectos`) o falta alguna subcarpeta de `CATEGORY_MAP` (`1_Residencial`, `2_Comercial`, `3_Industrial`). | Renombra la carpeta a `2.Proyectos` sin espacios o ajusta la constante `SOURCE_DIR` en [`upload.mjs`](upload.mjs), y verifica que existan las tres carpetas de categoría. |
| `AccessDenied`, `SignatureDoesNotMatch` o `InvalidAccessKeyId` | Credenciales incorrectas en `.env` o token de R2 sin permisos suficientes. | Verifica `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` en `.env`. En el panel de Cloudflare R2, confirma que el API Token tenga permiso **Object Read & Write** sobre el bucket indicado en `R2_BUCKET_NAME`. |
| `NoSuchBucket` | El nombre del bucket en `.env` no coincide con el bucket creado en Cloudflare R2. | Revisa `R2_BUCKET_NAME` en `.env` (sin espacios ni barras). |
| Una carpeta no aparece en `r2-manifest.json` | La carpeta no tiene archivos `.jpg`, `.jpeg`, `.png` o `.webp` en su primer nivel, o las fotos están dentro de subcarpetas adicionales. | Mueve las imágenes directamente dentro de la carpeta del proyecto y asegúrate de que estén en un formato soportado. |
#   r 2 - u p l o a d e r  
 