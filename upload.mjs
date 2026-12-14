import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import 'dotenv/config';

// === CONFIGURACIÓN ===
// Cambia esta ruta a donde descargaste tu carpeta "2. Proyectos"
const SOURCE_DIR = path.resolve('./2.Proyectos');
const MANIFEST_OUT = path.resolve('./r2-manifest.json');
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const CATEGORY_MAP = {
  '1_Residencial': { key: 'residencial', hasCityLevel: true },
  '2_Comercial': { key: 'comercial', hasCityLevel: false },
  '3_Industrial': { key: 'industrial', hasCityLevel: false },
};

const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

// Convierte "1_Casa Aillón" o "Copia de 1_Exterior.png" en slug limpio
function slugify(text) {
  return text
    .replace(/^Copia de\s+/i, '')
    .replace(/^\d+[\s._-]*/, '') // quita prefijo numérico inicial
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita tildes
    .replace(/ñ/gi, 'n')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Extrae el número inicial para ordenar numéricamente (2 antes que 10)
function extractOrderNumber(filename) {
  const clean = filename.replace(/^Copia de\s+/i, '');
  const match = clean.match(/^(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 9999;
}

async function uploadBufferToR2(key, buffer) {
  await s3.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );
}

async function processProjectFolder(projectDir, categoryKey, cityRaw = null) {
  const folderName = path.basename(projectDir);
  const slug = slugify(folderName);
  const entries = await fs.readdir(projectDir, { withFileTypes: true });

  const imageFiles = entries
    .filter((e) => e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
    .map((e) => e.name)
    .sort((a, b) => extractOrderNumber(a) - extractOrderNumber(b));

  if (imageFiles.length === 0) {
    console.log(`⚠️  Omitido (sin imágenes): ${categoryKey}/${folderName}`);
    return null;
  }

  console.log(`\n📁 Procesando [${categoryKey}] ${folderName} -> slug: "${slug}" (${imageFiles.length} fotos)`);
  const uploadedPaths = [];

  for (let i = 0; i < imageFiles.length; i++) {
    const file = imageFiles[i];
    const inputPath = path.join(projectDir, file);
    const indexPrefix = String(i + 1).padStart(2, '0');
    const baseName = slugify(path.parse(file).name) || 'foto';
    const r2Key = `proyectos/${categoryKey}/${slug}/${indexPrefix}-${baseName}.webp`;

    // Optimizar a WebP (max 1920px de ancho, calidad 82%)
    const webpBuffer = await sharp(inputPath)
      .rotate() // respeta orientación EXIF antes de limpiar metadatos
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    await uploadBufferToR2(r2Key, webpBuffer);
    uploadedPaths.push(r2Key);
    console.log(`   ✅ Subido: ${r2Key} (${(webpBuffer.length / 1024).toFixed(0)} KB)`);
  }

  return {
    slug,
    originalFolder: folderName,
    category: categoryKey,
    locationHint: cityRaw ? cityRaw.replace(/^\d+_/, '') : '',
    coverImage: uploadedPaths[0],
    gallery: uploadedPaths,
  };
}

async function main() {
  const manifest = [];

  for (const [catFolder, config] of Object.entries(CATEGORY_MAP)) {
    const catPath = path.join(SOURCE_DIR, catFolder);
    const level1 = await fs.readdir(catPath, { withFileTypes: true });

    for (const entry of level1.filter((e) => e.isDirectory())) {
      if (config.hasCityLevel) {
        const cityPath = path.join(catPath, entry.name);
        const projects = await fs.readdir(cityPath, { withFileTypes: true });
        for (const proj of projects.filter((p) => p.isDirectory())) {
          const res = await processProjectFolder(path.join(cityPath, proj.name), config.key, entry.name);
          if (res) manifest.push(res);
        }
      } else {
        const res = await processProjectFolder(path.join(catPath, entry.name), config.key);
        if (res) manifest.push(res);
      }
    }
  }

  await fs.writeFile(MANIFEST_OUT, JSON.stringify(manifest, null, 2), 'utf-8');
  console.log(`\n🎉 Listo. ${manifest.length} proyectos subidos a R2.`);
  console.log(`📄 Manifiesto generado en: ${MANIFEST_OUT}`);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});