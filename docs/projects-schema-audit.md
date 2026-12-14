# Guía de Estructura del JSON de Proyectos — CORDOVA ARQUITECTOS

Referencia oficial de la estructura de datos utilizada en [`r2-manifest.json`](../r2-manifest.json) y en la colección `src/content/projects/<slug>.json` del sitio en Astro.

---

## 1. Cómo funciona y cómo agregar un nuevo proyecto

### ¿Cómo funciona el flujo?

1. El script [`upload.mjs`](../upload.mjs) recorre las carpetas de proyectos dentro de `2.Proyectos/` (`1_Residencial/<Ciudad>/<Proyecto>`, `2_Comercial/<Proyecto>` y `3_Industrial/<Proyecto>`).
2. Toma únicamente imágenes (`.jpg`, `.jpeg`, `.png`, `.webp`), las ordena numéricamente según su prefijo inicial (`1_`, `2_`, ..., `10_`), las optimiza a **WebP** (máx. `1920px` de ancho, calidad `82%`) y las sube a **Cloudflare R2** con la ruta:
   ```text
   proyectos/<categoria>/<slug>/<NN>-<nombre>.webp
   ```
3. Al finalizar, genera [`r2-manifest.json`](../r2-manifest.json) con el `slug`, `category`, `coverImage` (`01-...webp`) y `gallery` de cada proyecto, listo para pasarlo al JSON final de Astro (`src/content/projects/<slug>.json`).

### ¿Cómo agregar un nuevo proyecto?

1. **Crea la carpeta del proyecto** dentro de `2.Proyectos/` en la categoría correspondiente (si es `1_Residencial`, dentro de su carpeta de ciudad, por ejemplo `2.Proyectos/1_Residencial/4_Ambato/6_Casa_Nueva/`).
2. **Numera las fotografías** en el orden en que deben aparecer (`1_Fachada.jpg`, `2_Interior.jpg`, ...). La primera (`1_`) será siempre la portada (`coverImage`).
3. **Ejecuta el cargador:**
   ```bash
   node upload.mjs
   ```
4. **Arma el JSON del proyecto en Astro:** copia `slug`, `category`, `coverImage` y `gallery` desde [`r2-manifest.json`](../r2-manifest.json), agrega los datos del proyecto (`title`, `areaSqm`, `credits` y los campos opcionales que correspondan según las secciones siguientes) y guárdalo en `src/content/projects/<slug>.json`.

### ¿Qué pasa si vuelvo a ejecutar el script? (Sin duplicados)

- **Manteniendo la misma estructura de carpetas y nombres de archivo, no se generan duplicados.** El script calcula exactamente el mismo `slug` y la misma ruta (`Key`) en Cloudflare R2, por lo que simplemente **sobrescribe** el archivo existente en el bucket y regenera [`r2-manifest.json`](../r2-manifest.json) limpio.
- Solo si agregas, eliminas o reordenas fotos ya subidas (cambiando su prefijo `01-`, `02-`, etc.), se crearán nuevas claves para los nombres cambiados; las claves viejas no afectan al sitio porque Astro únicamente renderiza las rutas listadas en el JSON del proyecto.

---

## 2. Esquema Oficial (`src/content.config.ts`)

Todos los proyectos deben cumplir con el siguiente esquema de validación en **Astro + Zod**:

```ts
import { defineCollection, z } from 'astro:content';

export const CREDIT_ROLES = [
  'design',
  'construction',
  'team',
  'structural',
  'industrial',
  'interiors',
] as const;

const projects = defineCollection({
  type: 'data',
  schema: z.object({
    // Obligatorios
    slug: z.string(),
    title: z.string(),
    category: z.enum(['residencial', 'comercial', 'industrial', 'concursos']),
    areaSqm: z.number().positive(),
    credits: z
      .array(
        z.object({
          roleKey: z.enum(CREDIT_ROLES),
          names: z.array(z.string()).min(1),
        })
      )
      .min(1),
    coverImage: z.string(),
    gallery: z.array(z.string()).min(1),

    // Opcionales
    location: z.string().optional(),
    subLocation: z.string().optional(),
    year: z.number().int().min(1990).max(2100).optional(),
    award: z
      .object({
        es: z.string(),
        en: z.string(),
      })
      .optional(),
    description: z
      .object({
        es: z.string(),
        en: z.string(),
      })
      .optional(),
    featured: z.boolean().default(false),
  }),
});

export const collections = { projects };
```

---

## 3. Diccionario de Campos

### Campos obligatorios

| Campo | Tipo | Reglas y formato | Ejemplo |
| :--- | :--- | :--- | :--- |
| `slug` | `string` | Identificador único en `kebab-case` (sin tildes, espacios ni prefijos numéricos). Debe coincidir con el nombre del archivo `<slug>.json` y la carpeta en R2. | `"casa-vs"` |
| `title` | `string` | Nombre oficial del proyecto tal como se mostrará en la web. | `"Casa VS"` |
| `category` | `enum` | Solo admite: `"residencial"`, `"comercial"`, `"industrial"` o `"concursos"`. | `"residencial"` |
| `areaSqm` | `number` | Área construida en m² como número positivo puro (sin `"m²"`, sin espacios ni comas de miles). | `2672` |
| `credits` | `array` | Lista de objetos `{ roleKey, names }` con al menos 1 rol y al menos 1 nombre por rol. | Ver sección 4 |
| `coverImage` | `string` | Ruta relativa en Cloudflare R2 de la imagen de portada (siempre la `01-...webp` de `gallery`). | `"proyectos/residencial/casa-vs/01-fachada-frontal.webp"` |
| `gallery` | `array<string>` | Lista ordenada de rutas relativas en Cloudflare R2 (`.webp`). Mínimo 1 imagen. | `["proyectos/.../01-....webp"]` |

### Campos opcionales

| Campo | Tipo | Reglas y formato | Ejemplo |
| :--- | :--- | :--- | :--- |
| `location` | `string` | Ciudad o sector principal normalizado (con tildes, sin comas sueltas ni año pegado). | `"Cumbayá"`, `"Ambato"`, `"Letonia"` |
| `subLocation` | `string` | Urbanización, conjunto o detalle específico de ubicación. | `"Urb. Puerto Mocolí, Isla Mocolí"` |
| `year` | `number` | Año entero de 4 dígitos (entre `1990` y `2100`). | `2021` |
| `award` | `{ es, en }` | Reconocimiento o puesto en concurso, en ambos idiomas. | `{ "es": "Concurso: 1er Lugar", "en": "Competition: 1st Place" }` |
| `description` | `{ es, en }` | Reseña o memoria descriptiva del proyecto en español e inglés. | `{ "es": "...", "en": "..." }` |
| `featured` | `boolean` | Indica si el proyecto se destaca en portada/hero. Por defecto es `false`. | `false` |

> **Importante:** Si un campo opcional no tiene dato, **omítelo** del JSON en lugar de dejarlo como `""` o `null`.

---

## 4. Roles de Créditos (`credits`) e i18n

Cada entrada en `credits` usa una clave fija (`roleKey`) para que la interfaz traduzca automáticamente el título del rol según el idioma activo:

| `roleKey` | Español (`es.json`) | Inglés (`en.json`) | Uso habitual |
| :--- | :--- | :--- | :--- |
| `design` | `Diseño y Planificación` | `Design & Planning` | Arquitectos autores del diseño (obligatorio en todos los proyectos). |
| `construction` | `Construcción` | `Construction` | Empresa o responsable de la ejecución de obra (`Cordova Arquitectos`). |
| `team` | `Equipo` | `Team` | Colaboradores técnicos y arquitectos de apoyo. |
| `structural` | `Diseño Estructural` | `Structural Design` | Ingeniero o firma encargada del cálculo estructural. |
| `industrial` | `Diseño Industrial` | `Industrial Design` | Especialista en diseño o equipamiento industrial. |
| `interiors` | `Diseño de Interiores` | `Interior Design` | Responsable del interiorismo. |

### Fragmentos para `src/i18n/es.json` y `src/i18n/en.json`

```json
// src/i18n/es.json
{
  "projects": {
    "roles": {
      "design": "Diseño y Planificación",
      "construction": "Construcción",
      "team": "Equipo",
      "structural": "Diseño Estructural",
      "industrial": "Diseño Industrial",
      "interiors": "Diseño de Interiores"
    }
  }
}
```

```json
// src/i18n/en.json
{
  "projects": {
    "roles": {
      "design": "Design & Planning",
      "construction": "Construction",
      "team": "Team",
      "structural": "Structural Design",
      "industrial": "Industrial Design",
      "interiors": "Interior Design"
    }
  }
}
```

---

## 5. Ejemplos Reales

### Ejemplo mínimo (`multifamiliarz.json`)

```json
{
  "slug": "multifamiliarz",
  "title": "Multifamiliar Z",
  "category": "residencial",
  "location": "Cumbayá",
  "areaSqm": 750,
  "credits": [
    {
      "roleKey": "design",
      "names": ["Arq. Andrés Córdova"]
    }
  ],
  "coverImage": "proyectos/residencial/multifamiliarz/01-ingreso.webp",
  "gallery": [
    "proyectos/residencial/multifamiliarz/01-ingreso.webp",
    "proyectos/residencial/multifamiliarz/02-posterior.webp",
    "proyectos/residencial/multifamiliarz/03-interna.webp"
  ],
  "featured": false
}
```

### Ejemplo completo (`molinoindustrial.json`)

```json
{
  "slug": "molinoindustrial",
  "title": "Molino Industrial",
  "category": "industrial",
  "location": "Ambato",
  "areaSqm": 1500,
  "credits": [
    {
      "roleKey": "design",
      "names": ["Arq. Andrés Córdova", "Arq. Carlos Córdova"]
    },
    {
      "roleKey": "construction",
      "names": ["Cordova Arquitectos"]
    },
    {
      "roleKey": "structural",
      "names": ["Ing. Francisco Fernández"]
    },
    {
      "roleKey": "industrial",
      "names": ["F.P. Spomax S.A."]
    },
    {
      "roleKey": "team",
      "names": ["Ing. Eduardo Tumbaco", "Arq. Josué Valarezo"]
    }
  ],
  "coverImage": "proyectos/industrial/molinoindustrial/01-fachada.webp",
  "gallery": [
    "proyectos/industrial/molinoindustrial/01-fachada.webp",
    "proyectos/industrial/molinoindustrial/02-exterior.webp",
    "proyectos/industrial/molinoindustrial/03-exterior.webp",
    "proyectos/industrial/molinoindustrial/04-exterior.webp",
    "proyectos/industrial/molinoindustrial/05-exterior.webp",
    "proyectos/industrial/molinoindustrial/06-exterior.webp",
    "proyectos/industrial/molinoindustrial/07-foto.webp",
    "proyectos/industrial/molinoindustrial/08-foto.webp",
    "proyectos/industrial/molinoindustrial/09-foto.webp",
    "proyectos/industrial/molinoindustrial/10-foto.webp",
    "proyectos/industrial/molinoindustrial/11-foto.webp",
    "proyectos/industrial/molinoindustrial/12-foto.webp",
    "proyectos/industrial/molinoindustrial/13-foto.webp",
    "proyectos/industrial/molinoindustrial/14-foto.webp"
  ],
  "featured": false
}
```

---

## 6. Checklist rápido al agregar un proyecto

1. Verificar que `slug` coincida con el nombre de la carpeta subida a R2 y con el archivo `<slug>.json`.
2. Confirmar que `areaSqm` sea un número sin unidades (`440`, no `"440m²"`).
3. Usar únicamente los valores permitidos en `category` y `roleKey`.
4. Separar cada integrante en `names` como un elemento independiente del arreglo (`["Arq. Andrés Córdova", "Arq. Carlos Córdova"]`).
5. Copiar `coverImage` y `gallery` directamente desde [`r2-manifest.json`](../r2-manifest.json).
6. Omitir cualquier campo opcional (`subLocation`, `year`, `award`, `description`) si no aplica al proyecto.
