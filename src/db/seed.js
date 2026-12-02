import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { closePool, getClient, isDatabaseConfigured } from '../config/db.js';
import { env } from '../config/env.js';

const CATEGORIES = [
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

const BANNERS = [
  {
    title: 'Koleksi Buku Islami & Mainan Edukasi Anak Terpercaya',
    subtitle: 'Mitra resmi 20+ penerbit pilihan. Pembayaran otomatis tanpa konfirmasi manual.',
    image_url: 'https://placehold.co/1200x480/047857/ffffff?text=Gerai+Muslim+-+Buku+Islami+Anak',
    target_url: '/catalog',
    sort_order: 1,
  },
  {
    title: 'Open Pre-Order Buku Sirah & Bacaan Pilihan',
    subtitle: 'Pesan lebih awal seri cetak ulang favorit dengan jadwal estimasi pengiriman yang jelas.',
    image_url: 'https://placehold.co/1200x480/b45309/ffffff?text=Program+Pre-Order+Gerai+Muslim',
    target_url: '/catalog?status=preorder',
    sort_order: 2,
  },
  {
    title: 'Program Kemitraan Sekolah Islam, TK/PAUD & Reseller',
    subtitle: 'Diskon khusus mitra reseller, marketer, dan pengadaan perpustakaan sekolah.',
    image_url: 'https://placehold.co/1200x480/0f172a/ffffff?text=Mitra+Sekolah+%26+Reseller',
    target_url: '/catalog?status=sale',
    sort_order: 3,
  },
];

const PRODUCTS = [
  {
    category_slug: 'tauhid-dan-aqidah',
    name: 'Seri Akidah For Kids Mengenal Islam',
    slug: 'seri-akidah-for-kids-mengenal-islam-maalik-kids',
    sku: 'GM-TAU-001',
    publisher: 'Maalik Kids',
    age_range: '4-6 Tahun',
    book_format: 'Softcover',
    price: 85000,
    discount_price: 60000,
    stock: 24,
    weight_gram: 280,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Buku pengenalan dasar-dasar Islam dan rukun iman dengan ilustrasi ramah anak untuk membantu orang tua menanamkan tauhid sejak dini.',
    image_url: 'https://placehold.co/600x600/ecfdf5/065f46?text=Akidah+For+Kids',
    is_featured: true,
  },
  {
    category_slug: 'tauhid-dan-aqidah',
    name: 'Cerita Petualangan Tauhid Detektif Tauhid',
    slug: 'cerita-petualangan-tauhid-detektif-tauhid',
    sku: 'GM-TAU-002',
    publisher: 'Pinisi',
    age_range: '7-12 Tahun',
    book_format: 'Softcover',
    price: 95000,
    discount_price: null,
    stock: 18,
    weight_gram: 320,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Cerita petualangan seru anak SD yang melatih nalar kritis sekaligus mengokohkan pemahaman keesaan Allah melalui kisah sehari-hari.',
    image_url: 'https://placehold.co/600x600/ecfdf5/065f46?text=Detektif+Tauhid',
    is_featured: false,
  },
  {
    category_slug: 'adab-dan-akhlak',
    name: 'Komik Kecil Kecil Punya Adab',
    slug: 'komik-kecil-kecil-punya-adab-pqs',
    sku: 'GM-ADA-001',
    publisher: 'PQS',
    age_range: '7-12 Tahun',
    book_format: 'Komik',
    price: 78000,
    discount_price: 65000,
    stock: 30,
    weight_gram: 250,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Kumpulan komik pendek penuh warna yang mengajarkan adab kepada orang tua, guru, teman, dan lingkungan sekitar dengan bahasa ringan.',
    image_url: 'https://placehold.co/600x600/f0fdf4/166534?text=Kecil+Punya+Adab',
    is_featured: true,
  },
  {
    category_slug: 'adab-dan-akhlak',
    name: 'Sima Selalu Ingat Menjaga Adab',
    slug: 'sima-selalu-ingat-menjaga-adab-namla',
    sku: 'GM-ADA-002',
    publisher: 'Namla',
    age_range: '4-6 Tahun',
    book_format: 'Softcover',
    price: 68000,
    discount_price: null,
    stock: 15,
    weight_gram: 220,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Panduan bergambar untuk anak TK/PAUD agar terbiasa mempraktikkan adab makan, berbicara santun, dan berbagi dalam keseharian.',
    image_url: 'https://placehold.co/600x600/f0fdf4/166534?text=Sima+Menjaga+Adab',
    is_featured: false,
  },
  {
    category_slug: 'kisah-islami-dan-sirah',
    name: 'The Journey Of Rasulullah Muhammad (Sirah Nabawiyah)',
    slug: 'the-journey-of-rasulullah-muhammad-ahlan-sirah-nabawiyah',
    sku: 'GM-SIR-001',
    publisher: 'Ahlan',
    age_range: '7-12 Tahun',
    book_format: 'Hardcover',
    price: 363000,
    discount_price: 199650,
    stock: 20,
    weight_gram: 1200,
    is_preorder: true,
    preorder_estimate: 'Open PO cetak ulang ke-3, estimasi kirim 14 hari kerja',
    description: 'Buku sirah nabawiyah lengkap berisi 350+ episode perjalanan hidup Rasulullah shallallahu alaihi wa sallam dengan alur runtut untuk anak dan keluarga.',
    image_url: 'https://placehold.co/600x600/fffbeb/92400e?text=Journey+of+Rasulullah',
    is_featured: true,
  },
  {
    category_slug: 'kisah-islami-dan-sirah',
    name: 'Sepucuk Surat Untuk Nabi Tercinta Muhammad',
    slug: 'sepucuk-surat-untuk-nabi-tercinta-muhammad',
    sku: 'GM-SIR-002',
    publisher: 'Pinisi',
    age_range: '7-12 Tahun',
    book_format: 'Hardcover',
    price: 110000,
    discount_price: 88000,
    stock: 14,
    weight_gram: 420,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Mengenalkan keagungan akhlak dan pribadi Nabi Muhammad melalui narasi menyentuh yang menumbuhkan kecintaan anak kepada beliau.',
    image_url: 'https://placehold.co/600x600/fffbeb/92400e?text=Surat+Untuk+Nabi',
    is_featured: false,
  },
  {
    category_slug: 'kisah-islami-dan-sirah',
    name: 'Seri Teladan Orang Shalih Atha ibn Abi Rabah',
    slug: 'seri-teladan-orang-shalih-abunnada',
    sku: 'GM-SIR-003',
    publisher: 'Abunnada',
    age_range: '7-12 Tahun',
    book_format: 'Softcover',
    price: 75000,
    discount_price: null,
    stock: 16,
    weight_gram: 260,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Kisah keteladanan ulama salaf yang menumbuhkan semangat menuntut ilmu, kerendahan hati, dan kesabaran pada anak.',
    image_url: 'https://placehold.co/600x600/fffbeb/92400e?text=Teladan+Orang+Shalih',
    is_featured: false,
  },
  {
    category_slug: 'al-quran-dan-ibadah',
    name: 'My First Hijaiyah from The Quran',
    slug: 'my-first-hijaiyah-from-the-quran-maalik-kids',
    sku: 'GM-QUR-001',
    publisher: 'Maalik Kids',
    age_range: '0-3 Tahun',
    book_format: 'Board Book',
    price: 99000,
    discount_price: 59000,
    stock: 28,
    weight_gram: 350,
    is_preorder: false,
    preorder_estimate: null,
    description: "Mengenalkan huruf hijaiyah pertama bagi balita beserta contoh kosakata pilihan dari Al-Qur'an dengan ilustrasi cerah.",
    image_url: 'https://placehold.co/600x600/ecfeff/155e75?text=My+First+Hijaiyah',
    is_featured: true,
  },
  {
    category_slug: 'al-quran-dan-ibadah',
    name: 'Aktivitas Ngaji Kreatif Jilid 1-6',
    slug: 'aktivitas-ngaji-kreatif-1-6',
    sku: 'GM-QUR-002',
    publisher: 'At Tuqa',
    age_range: '4-6 Tahun',
    book_format: 'Softcover',
    price: 90000,
    discount_price: null,
    stock: 22,
    weight_gram: 400,
    is_preorder: false,
    preorder_estimate: null,
    description: "Paket 6 jilid lembar aktivitas belajar membaca Al-Qur'an bertahap dengan latihan menebalkan huruf dan mewarnai untuk TK/TPA.",
    image_url: 'https://placehold.co/600x600/ecfeff/155e75?text=Ngaji+Kreatif',
    is_featured: false,
  },
  {
    category_slug: 'bahasa-arab-dan-asing',
    name: 'Anak Islam Gemar Membaca (AIGM) Paket 5 Buku',
    slug: 'anak-islam-gemar-membaca-aigm-5-buku',
    sku: 'GM-BHS-001',
    publisher: 'At Tuqa',
    age_range: '4-6 Tahun',
    book_format: 'Softcover',
    price: 50000,
    discount_price: 25000,
    stock: 45,
    weight_gram: 300,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Metode belajar membaca bahasa Indonesia untuk anak usia PAUD/TK secara sistematis dalam 5 jilid ringkas dengan muatan nilai Islami.',
    image_url: 'https://placehold.co/600x600/f0f9ff/075985?text=AIGM+5+Buku',
    is_featured: true,
  },
  {
    category_slug: 'board-book-dan-balita',
    name: 'Seri Talqin Akhlak Anak (Ayah Tercinta & Bunda Tercinta)',
    slug: 'seri-talqin-akhlak-anak-abunnada',
    sku: 'GM-BRD-001',
    publisher: 'Abunnada',
    age_range: '0-3 Tahun',
    book_format: 'Board Book',
    price: 90000,
    discount_price: 72000,
    stock: 15,
    weight_gram: 380,
    is_preorder: true,
    preorder_estimate: 'Estimasi kirim 7 hari kerja',
    description: 'Board book tahan lama untuk membiasakan adab taat, hormat, dan berbakti kepada Ayah dan Bunda lewat pengulangan kalimat sederhana sehari-hari.',
    image_url: 'https://placehold.co/600x600/fdf2f8/9d174d?text=Talqin+Akhlak',
    is_featured: true,
  },
  {
    category_slug: 'board-book-dan-balita',
    name: 'Boardbook Perpustakaan Pertamaku',
    slug: 'boardbook-perpustakaan-pertamaku-gts-grow-the-seed',
    sku: 'GM-BRD-002',
    publisher: 'GTS Grow The Seed',
    age_range: '0-3 Tahun',
    book_format: 'Board Book',
    price: 262000,
    discount_price: 197000,
    stock: 12,
    weight_gram: 850,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Set board book mini box berisi pengenalan kosakata awal, warna, bentuk, dan benda sekitar yang pas digenggam tangan mungil balita.',
    image_url: 'https://placehold.co/600x600/fdf2f8/9d174d?text=Perpustakaan+Pertamaku',
    is_featured: false,
  },
  {
    category_slug: 'komik-novel-dan-bacaan-anak',
    name: 'Komik PJB Pengen Jadi Baik Haramain Melek Duit',
    slug: 'pjb-pengen-jadi-baik-haramain-melek-duit',
    sku: 'GM-KMK-001',
    publisher: 'Pinisi',
    age_range: '13+ Tahun',
    book_format: 'Komik',
    price: 100000,
    discount_price: 75000,
    stock: 19,
    weight_gram: 310,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Komik edukasi literasi keuangan syariah untuk remaja dan keluarga agar memahami pengelolaan uang secara halal, bijak, dan bebas riba.',
    image_url: 'https://placehold.co/600x600/eef2ff/3730a3?text=PJB+Melek+Duit',
    is_featured: false,
  },
  {
    category_slug: 'komik-novel-dan-bacaan-anak',
    name: 'Novel Anak Tere Liye Paket 4 Judul Seri Nusantara',
    slug: 'novel-anak-tere-liye-4-judul-seri-nusantara',
    sku: 'GM-NVL-001',
    publisher: 'Erlangga',
    age_range: '13+ Tahun',
    book_format: 'Softcover',
    price: 320000,
    discount_price: 272000,
    stock: 10,
    weight_gram: 950,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Bundling 4 novel bacaan remaja bermutu yang menanamkan keberanian, kejujuran, kerja keras, dan kepedulian sosial.',
    image_url: 'https://placehold.co/600x600/eef2ff/3730a3?text=Seri+Nusantara',
    is_featured: false,
  },
  {
    category_slug: 'sains-aktivitas-dan-pelajaran',
    name: 'Seri Sains Anak Ahlan Lengkap',
    slug: 'seri-sains-anak-ahlan-lengkap',
    sku: 'GM-SNS-001',
    publisher: 'Ahlan',
    age_range: '4-6 Tahun',
    book_format: 'Softcover',
    price: 48000,
    discount_price: 23000,
    stock: 35,
    weight_gram: 210,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Mengenalkan keajaiban ciptaan Allah di alam semesta melalui penjelasan sains sederhana yang mudah dipahami anak usia dini.',
    image_url: 'https://placehold.co/600x600/f0fdfa/115e59?text=Seri+Sains+Ahlan',
    is_featured: true,
  },
  {
    category_slug: 'sains-aktivitas-dan-pelajaran',
    name: 'Kamus Makanan Sedunia Bergambar',
    slug: 'kamus-makanan-sedunia',
    sku: 'GM-SNS-002',
    publisher: 'El Hana',
    age_range: '7-12 Tahun',
    book_format: 'Hardcover',
    price: 89000,
    discount_price: 35000,
    stock: 20,
    weight_gram: 420,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Ensiklopedia visual mengenal beragam makanan sehat dari berbagai penjuru dunia lengkap dengan fakta nutrisi dan kebiasaan makan baik.',
    image_url: 'https://placehold.co/600x600/f0fdfa/115e59?text=Kamus+Makanan',
    is_featured: false,
  },
  {
    category_slug: 'parenting-dan-mainan-edukasi',
    name: 'Magnetic Tiles 78pcs Mainan Edukasi Anak',
    slug: 'magnetic-tiles-78pcs-mainan-edukasi',
    sku: 'GM-MNN-001',
    publisher: 'El Hana',
    age_range: '4-6 Tahun',
    book_format: 'Mainan Edukasi',
    price: 340000,
    discount_price: 238000,
    stock: 11,
    weight_gram: 1800,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Balok magnetik 78 keping untuk melatih kreativitas ruang, motorik halus, mengenal bentuk geometri 3D, dan menjauhkan anak dari gawai.',
    image_url: 'https://placehold.co/600x600/fff7ed/9a3412?text=Magnetic+Tiles+78pcs',
    is_featured: true,
  },
  {
    category_slug: 'parenting-dan-mainan-edukasi',
    name: 'Anakku Maaf Kamu Terlalaikan',
    slug: 'anakku-maaf-kamu-terlalaikan-abunnada',
    sku: 'GM-PRT-001',
    publisher: 'Abunnada',
    age_range: 'Parenting & Umum',
    book_format: 'Softcover',
    price: 75000,
    discount_price: 62000,
    stock: 25,
    weight_gram: 290,
    is_preorder: false,
    preorder_estimate: null,
    description: 'Buku refleksi pengasuhan Islami bagi ayah dan ibu untuk memperbaiki pola komunikasi, kehadiran emosional, dan pendidikan iman di rumah.',
    image_url: 'https://placehold.co/600x600/fff7ed/9a3412?text=Buku+Parenting',
    is_featured: false,
  },
];

/**
 * Mengisi data awal (admin, 9 kategori bersih, 3 banner, dan 18 produk Gerai Muslim) secara idempoten.
 */
export async function runSeed() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'DATABASE_URL pada backend/.env belum diisi. Ganti GANTI_PASSWORD_POSTGRES dengan password PostgreSQL lokal Anda.'
    );
  }

  const client = await getClient();

  try {
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(env.adminDefaultPassword, 10);
    await client.query(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)
       ON CONFLICT (email)
       DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, is_active = TRUE, updated_at = NOW()`,
      ['Admin Gerai Muslim', env.adminDefaultEmail, passwordHash]
    );

    const categoryMap = new Map();
    for (const cat of CATEGORIES) {
      const res = await client.query(
        `INSERT INTO categories (name, slug, description, sort_order, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (slug)
         DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, sort_order = EXCLUDED.sort_order, is_active = TRUE, updated_at = NOW()
         RETURNING id`,
        [cat.name, cat.slug, cat.description, cat.sort_order]
      );
      categoryMap.set(cat.slug, res.rows[0].id);
    }

    for (const banner of BANNERS) {
      const existing = await client.query('SELECT id FROM banners WHERE title = $1 LIMIT 1', [banner.title]);
      if (existing.rowCount === 0) {
        await client.query(
          `INSERT INTO banners (title, subtitle, image_url, target_url, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, TRUE)`,
          [banner.title, banner.subtitle, banner.image_url, banner.target_url, banner.sort_order]
        );
      }
    }

    for (const product of PRODUCTS) {
      const categoryId = categoryMap.get(product.category_slug) ?? null;
      await client.query(
        `INSERT INTO products (
           category_id, name, slug, sku, publisher, age_range, book_format,
           price, discount_price, stock, weight_gram, is_preorder, preorder_estimate,
           description, image_url, is_featured, is_active
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, TRUE)
         ON CONFLICT (slug)
         DO UPDATE SET
           category_id = EXCLUDED.category_id,
           name = EXCLUDED.name,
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
           is_active = TRUE,
           updated_at = NOW()`,
        [
          categoryId,
          product.name,
          product.slug,
          product.sku,
          product.publisher,
          product.age_range,
          product.book_format,
          product.price,
          product.discount_price,
          product.stock,
          product.weight_gram,
          product.is_preorder,
          product.preorder_estimate,
          product.description,
          product.image_url,
          product.is_featured,
        ]
      );
    }

    await client.query('COMMIT');
    console.log(
      `Seeding berhasil: 1 admin (${env.adminDefaultEmail}), ${CATEGORIES.length} kategori bersih, ${BANNERS.length} banner, dan ${PRODUCTS.length} produk Gerai Muslim.`
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
  runSeed()
    .catch((error) => {
      console.error('Gagal menjalankan seeding database:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
