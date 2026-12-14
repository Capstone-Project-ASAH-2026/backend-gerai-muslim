import { env } from '../config/env.js';
import { AppError, CAPTION_CHANNELS } from '../utils/validators.js';

const CHANNEL_LABELS = { tiktok: 'TikTok', whatsapp: 'WhatsApp', web: 'Website' };

export function formatRupiahPlain(amount) {
  return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(amount) || 0)}`;
}

/**
 * Spesifikasi buku yang boleh dipakai sebagai bahan caption (hanya data nyata dari database).
 */
export function buildProductSpec(product) {
  const hasDiscount = product.discount_price !== null && product.discount_price !== undefined;
  return {
    name: product.name,
    publisher: product.publisher,
    age_range: product.age_range,
    book_format: product.book_format || null,
    price: Number(product.price),
    discount_price: hasDiscount ? Number(product.discount_price) : null,
    selling_price: hasDiscount ? Number(product.discount_price) : Number(product.price),
    is_preorder: Boolean(product.is_preorder),
    preorder_estimate: product.preorder_estimate || null,
    in_stock: Number(product.stock) > 0,
    description: String(product.description || '').slice(0, 600),
  };
}

/**
 * Mengambil seluruh nominal harga yang disebut di dalam teks (Rp 85.000, Rp85rb, 85k, dst.).
 */
export function extractMentionedPrices(text) {
  const prices = new Set();
  const source = String(text || '');

  for (const match of source.matchAll(/Rp\.?\s*([\d][\d.,]*)(?:\s*(rb|ribu|k|jt|juta))?/gi)) {
    let digits = match[1].replace(/[.,](?=\d{3}(\D|$))/g, '').replace(/[.,]/g, '');
    let value = Number(digits);
    const unit = (match[2] || '').toLowerCase();
    if (unit === 'rb' || unit === 'ribu' || unit === 'k') value *= 1000;
    if (unit === 'jt' || unit === 'juta') value *= 1000000;
    if (Number.isFinite(value) && value > 0) prices.add(value);
  }

  for (const match of source.matchAll(/\b(\d{1,3})\s?(rb|ribu|k)\b/gi)) {
    prices.add(Number(match[1]) * 1000);
  }

  return Array.from(prices);
}

/**
 * Nominal harga di teks yang TIDAK cocok dengan harga asli produk (indikasi harga karangan).
 */
export function findUnverifiedPrices(text, spec) {
  const allowed = new Set([spec.price, spec.discount_price, spec.selling_price].filter((v) => v !== null));
  return extractMentionedPrices(text).filter((value) => !allowed.has(value));
}

/**
 * Caption cadangan yang disusun murni dari spesifikasi nyata (dipakai bila AI-Service tidak tersedia
 * atau mengarang harga).
 */
export function buildTemplateCaption(spec, channel) {
  const priceLine = spec.discount_price
    ? `Harga spesial ${formatRupiahPlain(spec.discount_price)} (normal ${formatRupiahPlain(spec.price)})`
    : `Harga ${formatRupiahPlain(spec.price)}`;
  const statusLine = spec.is_preorder
    ? `Sistem Pre-Order${spec.preorder_estimate ? ` — ${spec.preorder_estimate}` : ''}`
    : spec.in_stock
    ? 'Ready stock'
    : 'Stok sedang kosong, titip kontak di website agar dikabari saat tersedia';
  const meta = [spec.publisher && `Penerbit ${spec.publisher}`, spec.age_range && `Usia ${spec.age_range}`, spec.book_format]
    .filter(Boolean)
    .join(' · ');
  const summary = spec.description.replace(/\s+/g, ' ').trim().slice(0, 160);

  if (channel === 'tiktok') {
    return [
      `📚 ${spec.name}`,
      summary ? `${summary}${summary.length >= 160 ? '…' : ''}` : '',
      `${meta}`,
      `${priceLine} | ${statusLine}`,
      'Cek di website Gerai Muslim, link di bio ✨',
      '#GeraiMuslim #BukuAnakIslami #BukuAnak #ParentingMuslim',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (channel === 'whatsapp') {
    return [
      "Assalamu'alaikum Bunda/Ayah 🌿",
      `Rekomendasi bacaan: *${spec.name}*`,
      meta,
      summary ? `${summary}${summary.length >= 160 ? '…' : ''}` : '',
      `${priceLine}. ${statusLine}.`,
      'Pesan lewat website Gerai Muslim atau balas chat ini ya 🙏',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `${spec.name}`,
    `${meta}`,
    summary ? `${summary}${summary.length >= 160 ? '…' : ''}` : '',
    `${priceLine}. ${statusLine}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Menyusun caption: meminta AI-Service bila tersedia, lalu menolak hasil yang menyebut harga
 * yang tidak sesuai data produk. Jika gagal, memakai template berbasis spesifikasi nyata.
 */
export async function generateProductCaption(product, channel) {
  if (!CAPTION_CHANNELS.includes(channel)) {
    throw new AppError('Kanal caption tidak valid', 400, [
      { field: 'channel', message: `Kanal harus salah satu dari: ${CAPTION_CHANNELS.join(', ')}` },
    ]);
  }

  const spec = buildProductSpec(product);
  const fallback = (warning) => ({ caption: buildTemplateCaption(spec, channel), source: 'template', warning });

  if (!env.aiServiceUrl) {
    return fallback('AI-Service belum dikonfigurasi, caption disusun dari template spesifikasi buku.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.aiServiceTimeoutMs);

  try {
    const response = await fetch(`${env.aiServiceUrl}${env.aiServiceCaptionPath}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel,
        channel_label: CHANNEL_LABELS[channel],
        product: spec,
        rules: [
          'Gunakan hanya data pada objek product.',
          'Jangan mengarang atau menebak harga; sebut harga hanya bila sama persis dengan price/discount_price.',
          'Jangan menjanjikan stok, diskon, atau tanggal yang tidak ada pada data.',
        ],
      }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);
    const caption = typeof data?.caption === 'string' ? data.caption.trim() : '';
    if (!response.ok || !caption) {
      return fallback('AI-Service belum dapat menyusun caption, memakai template spesifikasi buku.');
    }

    const wrongPrices = findUnverifiedPrices(caption, spec);
    if (wrongPrices.length > 0) {
      return fallback('Draf AI menyebut harga yang tidak sesuai data produk, jadi diganti template yang akurat.');
    }

    return { caption, source: 'ai', warning: null };
  } catch {
    return fallback('AI-Service tidak dapat dihubungi, memakai template spesifikasi buku.');
  } finally {
    clearTimeout(timer);
  }
}
