import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getClient, isDatabaseConfigured } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.join(__dirname, 'scraped_catalog.json');
const UPLOADS_PRODUCTS_DIR = path.resolve(__dirname, '../../uploads/products');

const CLEAN_CATEGORIES = [
  {
    name: 'Tauhid & Aqidah',
    slug: 'tauhid-dan-aqidah',
    description: 'Buku pengenalan Allah, rukun iman, aqidah dasar, dan tauhid untuk anak hingga remaja.',
    sort_order: 1,
  },
  {
    name: 'Adab & Akhlak',
    slug: 'adab-dan-akhlak',
    description: 'Pembiasaan adab harian, akhlak mulia, dan karakter Islami anak di rumah maupun sekolah.',
    sort_order: 2,
  },
  {
    name: 'Kisah Islami & Sirah',
    slug: 'kisah-islami-dan-sirah',
    description: 'Sirah Nabawiyah, kisah para nabi, sahabat, ulama, serta teladan tokoh Islami shahih.',
    sort_order: 3,
  },
  {
    name: "Al-Qur'an & Ibadah",
    slug: 'al-quran-dan-ibadah',
    description: "Mushaf, panduan belajar Al-Qur'an, fiqih ibadah praktis, serta kumpulan doa dan dzikir.",
    sort_order: 4,
  },
  {
    name: 'Bahasa Arab & Asing',
    slug: 'bahasa-arab-dan-asing',
    description: 'Buku belajar bahasa Arab, bahasa Inggris, dan buku bilingual edukatif anak.',
    sort_order: 5,
  },
  {
    name: 'Board Book & Balita',
    slug: 'board-book-dan-balita',
    description: 'Buku tebal anti-sobek, popup book, dan wipe clean book aman untuk bayi serta balita.',
    sort_order: 6,
  },
  {
    name: 'Komik, Novel & Bacaan Anak',
    slug: 'komik-novel-dan-bacaan-anak',
    description: 'Komik Islami positif, seri cerita anak, hingga novel remaja sarat hikmah.',
    sort_order: 7,
  },
  {
    name: 'Sains, Aktivitas & Pelajaran',
    slug: 'sains-aktivitas-dan-pelajaran',
    description: 'Ensiklopedia, sains & eksperimen, buku aktivitas, calistung, coding, dan pelajaran sekolah.',
    sort_order: 8,
  },
  {
    name: 'Parenting & Mainan Edukasi',
    slug: 'parenting-dan-mainan-edukasi',
    description: 'Panduan pengasuhan Islami orang tua, mainan Montessori, magnetic tiles, flashcard, dan poster.',
    sort_order: 9,
  },
];

function sanitizeDescriptionText(text = '') {
  return String(text)
    .replace(/^[!?]+\s*/gm, '')
    .replace(/\?\s*(?=[A-Z])/g, '')
    .replace(/_([^_\n]+)_/g, '$1')
    .trim() || 'Buku bacaan dan media edukasi pilihan dari Gerai Muslim Depok.';
}

async function downloadProductImage(sourceUrl, olseraId) {
  if (!sourceUrl) return null;
  const extMatch = sourceUrl.match(/\.(jpe?g|png|webp)(?:$|\?)/i);
  const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  const fileName = `gm-olsera-${olseraId}.${ext}`;
  const targetPath = path.join(UPLOADS_PRODUCTS_DIR, fileName);
  const publicPath = `/uploads/products/${fileName}`;

  try {
    const stat = await fs.stat(targetPath);
    if (stat.size > 1024) {
      return { imageUrl: publicPath, downloaded: false, reused: true };
    }
  } catch {
    // File belum ada, lanjut unduh
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const resp = await fetch(sourceUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'GeraiMuslimCatalogImporter/1.0' },
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return { imageUrl: sourceUrl, downloaded: false, reused: false };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1024) {
      return { imageUrl: sourceUrl, downloaded: false, reused: false };
    }

    await fs.writeFile(targetPath, buf);
    return { imageUrl: publicPath, downloaded: true, reused: false };
  } catch {
    return { imageUrl: sourceUrl, downloaded: false, reused: false };
  }
}

async function main() {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL belum dikonfigurasi pada backend/.env');
  }

  const rawJson = await fs.readFile(DATA_PATH, 'utf8');
  const catalogItems = JSON.parse(rawJson);
  if (!Array.isArray(catalogItems) || catalogItems.length === 0) {
    throw new Error('scraped_catalog.json kosong atau tidak valid');
  }

  await fs.mkdir(UPLOADS_PRODUCTS_DIR, { recursive: true });

  console.log(`Mengunduh foto sampul asli untuk ${catalogItems.length} produk...`);
  let downloadedCount = 0;
  let reusedCount = 0;
  let fallbackCount = 0;

  // Unduh foto secara bertahap (batch paralel 6 agar cepat namun sopan)
  const resolvedImages = new Array(catalogItems.length);
  const batchSize = 6;
  for (let i = 0; i < catalogItems.length; i += batchSize) {
    const slice = catalogItems.slice(i, i + batchSize);
    const results = await Promise.all(
      slice.map((item) => downloadProductImage(item.source_image_url, item.olsera_id))
    );
    results.forEach((res, offset) => {
      resolvedImages[i + offset] = res?.imageUrl || catalogItems[i + offset].source_image_url;
      if (res?.downloaded) downloadedCount += 1;
      else if (res?.reused) reusedCount += 1;
      else fallbackCount += 1;
    });
  }
  console.log(
    `Foto selesai: ${downloadedCount} diunduh baru, ${reusedCount} sudah ada di lokal, ${fallbackCount} fallback CDN.`
  );

  const client = await getClient();
  let upsertedCount = 0;

  try {
    await client.query('BEGIN');

    // 1. Pastikan 9 kategori bersih tersedia
    const categoryIdBySlug = new Map();
    for (const cat of CLEAN_CATEGORIES) {
      const catRes = await client.query(
        `INSERT INTO categories (name, slug, description, sort_order, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (slug) DO UPDATE
           SET name = EXCLUDED.name,
               description = EXCLUDED.description,
               sort_order = EXCLUDED.sort_order,
               is_active = TRUE,
               updated_at = NOW()
         RETURNING id, slug`,
        [cat.name, cat.slug, cat.description, cat.sort_order]
      );
      categoryIdBySlug.set(catRes.rows[0].slug, catRes.rows[0].id);
    }

    // 2. Nonaktifkan produk dummy seed lama (menggunakan placeholder / GM- awal bukan GM-OLS-)
    await client.query(
      `UPDATE products
       SET is_active = FALSE, is_featured = FALSE, updated_at = NOW()
       WHERE sku NOT LIKE 'GM-OLS-%'
         AND sku NOT IN (SELECT unnest($1::text[]))
         AND (image_url IS NULL OR image_url LIKE '%placehold.co%')`,
      [catalogItems.map((p) => p.sku)]
    );

    // 3. Upsert seluruh produk nyata hasil scraping geraimuslim.id
    for (let idx = 0; idx < catalogItems.length; idx += 1) {
      const item = catalogItems[idx];
      const categoryId = categoryIdBySlug.get(item.category_slug) || categoryIdBySlug.get('adab-dan-akhlak');
      const finalImageUrl = resolvedImages[idx];
      const cleanDesc = sanitizeDescriptionText(item.description);

      await client.query(
        `INSERT INTO products (
           category_id, name, slug, sku, publisher, age_range, book_format,
           price, discount_price, stock, weight_gram, is_preorder, preorder_estimate,
           description, image_url, is_featured, is_active
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         ON CONFLICT (sku) DO UPDATE
           SET category_id = EXCLUDED.category_id,
               name = EXCLUDED.name,
               slug = EXCLUDED.slug,
               publisher = EXCLUDED.publisher,
               age_range = EXCLUDED.age_range,
               book_format = EXCLUDED.book_format,
               price = EXCLUDED.price,
               discount_price = EXCLUDED.discount_price,
               stock = EXCLUDED.stock,
               weight_gram = EXCLUDED.weight_gram,
               is_preorder = EXCLUDED.is_preorder,
               preorder_estimate = EXCLUDED.preorder_estimate,
               description = EXCLUDED.description,
               image_url = EXCLUDED.image_url,
               is_featured = EXCLUDED.is_featured,
               is_active = EXCLUDED.is_active,
               updated_at = NOW()`,
        [
          categoryId,
          item.name,
          item.slug,
          item.sku,
          item.publisher,
          item.age_range,
          item.book_format,
          item.price,
          item.discount_price,
          item.stock,
          item.weight_gram,
          item.is_preorder,
          item.preorder_estimate,
          cleanDesc,
          finalImageUrl,
          item.is_featured,
          item.is_active,
        ]
      );
      upsertedCount += 1;
    }

    // 4. Perbarui banner utama #1 agar memakai redaksi editorial bersih (anti-AI-slop)
    await client.query(
      `UPDATE banners
       SET title = 'Kurasi Bacaan Islami & Edukasi untuk Tumbuh Kembang Anak.',
           subtitle = 'Pilihan board book balita, kisah nabi, adab harian, hingga mainan edukasi dari penerbit Ahlan, Pinisi, PQS, El Hana, dan mitra resmi lainnya.',
           target_url = '/catalog',
           updated_at = NOW()
       WHERE sort_order = 1`
    );

    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan
    }
    throw err;
  } finally {
    client.release();
  }

  console.log(`Impor katalog selesai: ${upsertedCount} produk nyata dari geraimuslim.id aktif di PostgreSQL.`);
}

main()
  .catch((err) => {
    console.error('Gagal mengimpor katalog:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
