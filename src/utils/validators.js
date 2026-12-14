export const AGE_RANGES = [
  '0-3 Tahun',
  '4-6 Tahun',
  '7-12 Tahun',
  '13+ Tahun',
  'Parenting & Umum',
];

export const VOUCHER_CODE_PATTERN = /^[A-Z0-9_-]{3,40}$/;

export const PARTNER_TYPES = ['Sekolah Islam / TK / PAUD / TPA', 'Reseller / Marketer', 'Lainnya'];
export const PARTNER_STATUSES = ['Baru', 'Dihubungi', 'Disetujui', 'Ditolak'];

export const ORDER_STATUSES = [
  'Menunggu pembayaran',
  'Dibayar',
  'Diproses',
  'Dikirim',
  'Selesai',
  'Gagal',
  'Kedaluwarsa',
  'Dibatalkan',
];

/**
 * Custom error terstruktur untuk respons REST API yang konsisten.
 */
export class AppError extends Error {
  constructor(message, statusCode = 400, errors = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

/**
 * Mengubah teks menjadi URL slug yang bersih.
 */
export function slugify(text = '') {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
}

/**
 * Memeriksa apakah nilai merupakan bilangan bulat valid (menolak huruf/desimal).
 */
export function parseStrictInteger(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) return null;
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Mengonversi nilai boolean dari JSON maupun multipart/form-data.
 */
export function parseBoolean(value, defaultValue = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  }
  return defaultValue;
}

/**
 * Memvalidasi nomor telepon/HP Indonesia (menolak huruf, panjang 9-15 digit).
 */
export function isValidPhone(phone) {
  if (typeof phone !== 'string') return false;
  const trimmed = phone.trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return false;
  if (!/^[0-9+\-\s()]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

/**
 * Validasi payload pembuatan atau pembaruan produk admin.
 */
export function validateProductPayload(body = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      errors.push({ field: 'name', message: 'Nama produk wajib diisi' });
    } else {
      data.name = name;
    }
  }

  if (!partial || body.publisher !== undefined) {
    const publisher = typeof body.publisher === 'string' ? body.publisher.trim() : '';
    if (!publisher) {
      errors.push({ field: 'publisher', message: 'Nama penerbit wajib diisi' });
    } else {
      data.publisher = publisher;
    }
  }

  if (!partial || body.age_range !== undefined) {
    const ageRange = typeof body.age_range === 'string' ? body.age_range.trim() : '';
    if (!ageRange) {
      errors.push({ field: 'age_range', message: 'Rentang usia wajib diisi' });
    } else {
      data.age_range = ageRange;
    }
  }

  if (!partial || body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description) {
      errors.push({ field: 'description', message: 'Deskripsi produk wajib diisi' });
    } else {
      data.description = description;
    }
  }

  if (!partial || body.price !== undefined) {
    const price = parseStrictInteger(body.price);
    if (price === null || price <= 0) {
      errors.push({ field: 'price', message: 'Harga produk harus berupa angka lebih dari 0' });
    } else {
      data.price = price;
    }
  }

  if (body.discount_price !== undefined) {
    if (body.discount_price === '' || body.discount_price === null) {
      data.discount_price = null;
    } else {
      const discountPrice = parseStrictInteger(body.discount_price);
      if (discountPrice === null || discountPrice <= 0) {
        errors.push({ field: 'discount_price', message: 'Harga diskon harus berupa angka lebih dari 0' });
      } else if (data.price !== undefined && discountPrice >= data.price) {
        errors.push({ field: 'discount_price', message: 'Harga diskon harus lebih kecil dari harga normal' });
      } else {
        data.discount_price = discountPrice;
      }
    }
  }

  if (!partial || body.stock !== undefined) {
    const stock = parseStrictInteger(body.stock);
    if (stock === null || stock < 0) {
      errors.push({ field: 'stock', message: 'Stok produk harus berupa bilangan bulat 0 atau lebih' });
    } else {
      data.stock = stock;
    }
  }

  if (body.weight_gram !== undefined && body.weight_gram !== '') {
    const weight = parseStrictInteger(body.weight_gram);
    if (weight === null || weight <= 0) {
      errors.push({ field: 'weight_gram', message: 'Berat produk (gram) harus berupa angka lebih dari 0' });
    } else {
      data.weight_gram = weight;
    }
  } else if (!partial) {
    data.weight_gram = 300;
  }

  if (body.category_id !== undefined && body.category_id !== '' && body.category_id !== null) {
    const categoryId = parseStrictInteger(body.category_id);
    if (categoryId === null || categoryId <= 0) {
      errors.push({ field: 'category_id', message: 'Kategori produk tidak valid' });
    } else {
      data.category_id = categoryId;
    }
  } else if (body.category_id === '' || body.category_id === null) {
    data.category_id = null;
  }

  if (body.sku !== undefined && typeof body.sku === 'string' && body.sku.trim()) {
    data.sku = body.sku.trim().toUpperCase();
  }

  if (body.slug !== undefined && typeof body.slug === 'string' && body.slug.trim()) {
    data.slug = slugify(body.slug);
  }

  if (body.book_format !== undefined) {
    data.book_format = typeof body.book_format === 'string' && body.book_format.trim() ? body.book_format.trim() : null;
  }

  if (!partial || body.is_preorder !== undefined) {
    data.is_preorder = parseBoolean(body.is_preorder, false);
  }

  if (body.preorder_estimate !== undefined) {
    data.preorder_estimate =
      typeof body.preorder_estimate === 'string' && body.preorder_estimate.trim()
        ? body.preorder_estimate.trim()
        : null;
  }

  if (body.image_url !== undefined) {
    data.image_url = typeof body.image_url === 'string' && body.image_url.trim() ? body.image_url.trim() : null;
  }

  if (!partial || body.is_featured !== undefined) {
    data.is_featured = parseBoolean(body.is_featured, false);
  }

  if (!partial || body.is_active !== undefined) {
    data.is_active = parseBoolean(body.is_active, true);
  }

  if (errors.length > 0) {
    throw new AppError('Data produk tidak valid', 400, errors);
  }

  return data;
}

/**
 * Validasi payload checkout pesanan pelanggan.
 */
export function validateOrderPayload(body = {}) {
  const errors = [];

  const customerName = typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
  if (!customerName) {
    errors.push({ field: 'customer_name', message: 'Nama penerima wajib diisi' });
  }

  const customerPhone = typeof body.customer_phone === 'string' ? body.customer_phone.trim() : '';
  if (!customerPhone) {
    errors.push({ field: 'customer_phone', message: 'Nomor HP wajib diisi' });
  } else if (!isValidPhone(customerPhone)) {
    errors.push({ field: 'customer_phone', message: 'Nomor HP hanya boleh berisi angka yang valid (9-15 digit)' });
  }

  const customerEmail =
    typeof body.customer_email === 'string' && body.customer_email.trim() ? body.customer_email.trim() : null;
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    errors.push({ field: 'customer_email', message: 'Format email tidak valid' });
  }

  const shippingAddress = typeof body.shipping_address === 'string' ? body.shipping_address.trim() : '';
  if (!shippingAddress) {
    errors.push({ field: 'shipping_address', message: 'Alamat pengiriman wajib diisi' });
  }

  const city = typeof body.city === 'string' ? body.city.trim() : '';
  if (!city) {
    errors.push({ field: 'city', message: 'Kota/Kabupaten pengiriman wajib diisi' });
  }

  const postalCode =
    typeof body.postal_code === 'string' && body.postal_code.trim() ? body.postal_code.trim() : null;
  const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;

  const voucherCode = typeof body.voucher_code === 'string' ? body.voucher_code.trim().toUpperCase() : '';
  if (voucherCode && !VOUCHER_CODE_PATTERN.test(voucherCode)) {
    errors.push({ field: 'voucher_code', message: 'Format kode voucher tidak valid' });
  }

  const normalizedItems = [];
  if (!Array.isArray(body.items) || body.items.length === 0) {
    errors.push({ field: 'items', message: 'Keranjang belanja tidak boleh kosong' });
  } else {
    body.items.forEach((item, index) => {
      const productId = parseStrictInteger(item?.product_id);
      const quantity = parseStrictInteger(item?.quantity);

      if (productId === null || productId <= 0) {
        errors.push({ field: `items[${index}].product_id`, message: 'ID produk tidak valid' });
      }
      if (quantity === null || quantity <= 0) {
        errors.push({ field: `items[${index}].quantity`, message: 'Jumlah pembelian harus minimal 1' });
      }

      if (productId && quantity && quantity > 0) {
        normalizedItems.push({ product_id: productId, quantity });
      }
    });
  }

  if (errors.length > 0) {
    throw new AppError('Data checkout tidak valid', 400, errors);
  }

  return {
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_email: customerEmail,
    shipping_address: shippingAddress,
    city,
    postal_code: postalCode,
    notes,
    voucher_code: voucherCode || null,
    items: normalizedItems,
  };
}

/**
 * Validasi perubahan status pesanan oleh admin (wajib nomor resi untuk status Dikirim).
 */
export function validateOrderStatusPayload(body = {}) {
  const errors = [];
  const status = typeof body.status === 'string' ? body.status.trim() : '';
  const trackingNumber =
    typeof body.tracking_number === 'string' && body.tracking_number.trim()
      ? body.tracking_number.trim()
      : null;

  if (!status || !ORDER_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      message: `Status pesanan harus salah satu dari: ${ORDER_STATUSES.join(', ')}`,
    });
  }

  if (status === 'Dikirim' && !trackingNumber) {
    errors.push({
      field: 'tracking_number',
      message: 'Nomor resi wajib diisi sebelum mengubah status pesanan menjadi Dikirim',
    });
  }

  if (errors.length > 0) {
    throw new AppError('Perubahan status pesanan tidak valid', 400, errors);
  }

  return { status, tracking_number: trackingNumber };
}

/**
 * Validasi payload registrasi akun pelanggan storefront.
 */
export function validateCustomerRegisterPayload(body = {}) {
  const errors = [];

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length < 2) {
    errors.push({ field: 'name', message: 'Nama lengkap wajib diisi minimal 2 karakter' });
  } else if (name.length > 120) {
    errors.push({ field: 'name', message: 'Nama lengkap maksimal 120 karakter' });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    errors.push({ field: 'email', message: 'Email wajib diisi' });
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push({ field: 'email', message: 'Format email tidak valid' });
  }

  const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  if (phone && !isValidPhone(phone)) {
    errors.push({ field: 'phone', message: 'Nomor HP hanya boleh berisi angka yang valid (9-15 digit)' });
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length < 6) {
    errors.push({ field: 'password', message: 'Kata sandi minimal 6 karakter' });
  } else if (password.length > 72) {
    errors.push({ field: 'password', message: 'Kata sandi maksimal 72 karakter' });
  }

  if (errors.length > 0) {
    throw new AppError('Data pendaftaran pelanggan tidak valid', 400, errors);
  }

  return { name, email, phone, password };
}

/**
 * Validasi payload pembaruan profil & alamat default pelanggan.
 */
export function validateCustomerProfilePayload(body = {}) {
  const errors = [];

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length < 2) {
    errors.push({ field: 'name', message: 'Nama lengkap wajib diisi minimal 2 karakter' });
  } else if (name.length > 120) {
    errors.push({ field: 'name', message: 'Nama lengkap maksimal 120 karakter' });
  }

  const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  if (phone && !isValidPhone(phone)) {
    errors.push({ field: 'phone', message: 'Nomor HP hanya boleh berisi angka yang valid (9-15 digit)' });
  }

  const defaultAddress =
    typeof body.default_address === 'string' && body.default_address.trim()
      ? body.default_address.trim()
      : null;
  const defaultCity =
    typeof body.default_city === 'string' && body.default_city.trim()
      ? body.default_city.trim().slice(0, 120)
      : null;
  const defaultPostalCode =
    typeof body.default_postal_code === 'string' && body.default_postal_code.trim()
      ? body.default_postal_code.trim().slice(0, 20)
      : null;

  if (errors.length > 0) {
    throw new AppError('Data profil pelanggan tidak valid', 400, errors);
  }

  return {
    name,
    phone,
    default_address: defaultAddress,
    default_city: defaultCity,
    default_postal_code: defaultPostalCode,
  };
}

/**
 * Mengubah input tanggal (YYYY-MM-DD atau ISO) menjadi Date. Tanggal polos dibaca sebagai
 * awal hari (atau akhir hari) zona waktu WIB agar sesuai dengan kalender admin.
 */
export function parseVoucherDate(value, { endOfDay = false } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const raw = String(value).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T${endOfDay ? '23:59:59' : '00:00:00'}+07:00`)
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * Validasi payload voucher admin (persen/nominal, min. belanja, kuota, tanggal aktif).
 */
export function validateVoucherPayload(body = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial) {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!VOUCHER_CODE_PATTERN.test(code)) {
      errors.push({
        field: 'code',
        message: 'Kode voucher 3-40 karakter: huruf kapital, angka, tanda hubung (-) atau garis bawah (_)',
      });
    } else {
      data.code = code;
    }
  }

  if (body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length > 200) {
      errors.push({ field: 'description', message: 'Deskripsi voucher maksimal 200 karakter' });
    } else {
      data.description = description || null;
    }
  }

  const needType = !partial || body.discount_type !== undefined;
  if (needType) {
    const type = typeof body.discount_type === 'string' ? body.discount_type.trim() : '';
    if (type !== 'percent' && type !== 'nominal') {
      errors.push({ field: 'discount_type', message: 'Jenis potongan harus persen atau nominal' });
    } else {
      data.discount_type = type;
    }
  }

  if (!partial || body.discount_value !== undefined) {
    const value = parseStrictInteger(body.discount_value);
    if (value === null || value <= 0) {
      errors.push({ field: 'discount_value', message: 'Nilai potongan harus berupa angka lebih dari 0' });
    } else {
      data.discount_value = value;
    }
  }

  if (data.discount_type === 'percent' && data.discount_value !== undefined && data.discount_value > 100) {
    errors.push({ field: 'discount_value', message: 'Potongan persen maksimal 100' });
  }

  if (!partial || body.min_purchase !== undefined) {
    const raw = body.min_purchase === undefined || body.min_purchase === '' ? 0 : body.min_purchase;
    const minPurchase = parseStrictInteger(raw);
    if (minPurchase === null || minPurchase < 0) {
      errors.push({ field: 'min_purchase', message: 'Minimal belanja harus berupa angka 0 atau lebih' });
    } else {
      data.min_purchase = minPurchase;
    }
  }

  if (body.quota !== undefined) {
    if (body.quota === '' || body.quota === null) {
      data.quota = null;
    } else {
      const quota = parseStrictInteger(body.quota);
      if (quota === null || quota <= 0) {
        errors.push({ field: 'quota', message: 'Kuota harus berupa angka lebih dari 0 (kosongkan jika tanpa batas)' });
      } else {
        data.quota = quota;
      }
    }
  }

  if (body.starts_at !== undefined) {
    const startsAt = parseVoucherDate(body.starts_at);
    if (startsAt === undefined) {
      errors.push({ field: 'starts_at', message: 'Tanggal mulai tidak valid' });
    } else {
      data.starts_at = startsAt;
    }
  }

  if (body.ends_at !== undefined) {
    const endsAt = parseVoucherDate(body.ends_at, { endOfDay: true });
    if (endsAt === undefined) {
      errors.push({ field: 'ends_at', message: 'Tanggal berakhir tidak valid' });
    } else {
      data.ends_at = endsAt;
    }
  }

  if (data.starts_at && data.ends_at && data.ends_at <= data.starts_at) {
    errors.push({ field: 'ends_at', message: 'Tanggal berakhir harus setelah tanggal mulai' });
  }

  if (!partial || body.is_active !== undefined) {
    data.is_active = parseBoolean(body.is_active, true);
  }

  if (errors.length > 0) {
    throw new AppError('Data voucher tidak valid', 400, errors);
  }

  return data;
}

/**
 * Validasi formulir pendaftaran mitra (sekolah / reseller) dari halaman /kemitraan.
 */
export function validatePartnerPayload(body = {}) {
  const errors = [];

  const contactName = typeof body.contact_name === 'string' ? body.contact_name.trim() : '';
  if (contactName.length < 2) {
    errors.push({ field: 'contact_name', message: 'Nama kontak wajib diisi minimal 2 karakter' });
  } else if (contactName.length > 120) {
    errors.push({ field: 'contact_name', message: 'Nama kontak maksimal 120 karakter' });
  }

  const organizationName = typeof body.organization_name === 'string' ? body.organization_name.trim() : '';
  if (organizationName.length < 2) {
    errors.push({ field: 'organization_name', message: 'Nama sekolah / usaha wajib diisi' });
  } else if (organizationName.length > 160) {
    errors.push({ field: 'organization_name', message: 'Nama sekolah / usaha maksimal 160 karakter' });
  }

  const partnerType = typeof body.partner_type === 'string' ? body.partner_type.trim() : '';
  if (!PARTNER_TYPES.includes(partnerType)) {
    errors.push({ field: 'partner_type', message: 'Pilih jenis kemitraan yang tersedia' });
  }

  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!phone) {
    errors.push({ field: 'phone', message: 'Nomor WhatsApp wajib diisi' });
  } else if (!isValidPhone(phone)) {
    errors.push({ field: 'phone', message: 'Nomor HP hanya boleh berisi angka yang valid (9-15 digit)' });
  }

  const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push({ field: 'email', message: 'Format email tidak valid' });
  }

  const city = typeof body.city === 'string' ? body.city.trim() : '';
  if (!city) {
    errors.push({ field: 'city', message: 'Kota/Kabupaten wajib diisi' });
  } else if (city.length > 120) {
    errors.push({ field: 'city', message: 'Kota/Kabupaten maksimal 120 karakter' });
  }

  const message = typeof body.message === 'string' && body.message.trim() ? body.message.trim() : null;
  if (message && message.length > 1000) {
    errors.push({ field: 'message', message: 'Pesan maksimal 1000 karakter' });
  }

  if (errors.length > 0) {
    throw new AppError('Data pendaftaran mitra tidak valid', 400, errors);
  }

  return {
    contact_name: contactName,
    organization_name: organizationName,
    partner_type: partnerType,
    phone,
    email,
    city,
    message,
  };
}

/**
 * Validasi titip kontak notifikasi stok kosong (minimal email atau No. WA).
 */
export function validateStockAlertPayload(body = {}) {
  const errors = [];

  const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push({ field: 'email', message: 'Format email tidak valid' });
  }

  const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  if (phone && !isValidPhone(phone)) {
    errors.push({ field: 'phone', message: 'Nomor HP hanya boleh berisi angka yang valid (9-15 digit)' });
  }

  if (errors.length === 0 && !email && !phone) {
    errors.push({ field: 'contact', message: 'Isi email atau nomor WhatsApp agar kami bisa mengabari Anda' });
  }

  if (errors.length > 0) {
    throw new AppError('Data pengingat stok tidak valid', 400, errors);
  }

  return { email, phone };
}

/**
 * Validasi ulasan pembeli: rating bulat 1-5 dan komentar opsional (maks. 1000 karakter).
 */
export function validateReviewPayload(body = {}) {
  const errors = [];

  const productId = parseStrictInteger(body.product_id);
  if (productId === null || productId <= 0) {
    errors.push({ field: 'product_id', message: 'Produk yang diulas tidak valid' });
  }

  const rating = parseStrictInteger(body.rating);
  if (rating === null || rating < 1 || rating > 5) {
    errors.push({ field: 'rating', message: 'Rating harus berupa angka 1 sampai 5' });
  }

  const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim() : null;
  if (comment && comment.length > 1000) {
    errors.push({ field: 'comment', message: 'Ulasan maksimal 1000 karakter' });
  }

  if (errors.length > 0) {
    throw new AppError('Data ulasan tidak valid', 400, errors);
  }

  return { product_id: productId, rating, comment };
}

/**
 * Membandingkan dua nomor HP Indonesia tanpa terpengaruh spasi/tanda hubung atau awalan 0 vs +62.
 */
export function phonesMatch(a, b) {
  const normalize = (value) => {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (digits.startsWith('62')) return `0${digits.slice(2)}`;
    return digits;
  };
  const left = normalize(a);
  const right = normalize(b);
  return left.length >= 9 && left === right;
}

export const ADMIN_LEVELS = ['owner', 'staff'];
export const CAPTION_CHANNELS = ['tiktok', 'whatsapp', 'web'];

/**
 * Rentang grafik dashboard: 7 atau 30 hari (default 7).
 */
export function parseChartRange(value) {
  const days = parseStrictInteger(value);
  return days === 30 ? 30 : 7;
}

/**
 * Validasi akun staf pengemasan yang dibuat Pemilik Toko.
 */
export function validateStaffPayload(body = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2) {
      errors.push({ field: 'name', message: 'Nama staf wajib diisi minimal 2 karakter' });
    } else if (name.length > 120) {
      errors.push({ field: 'name', message: 'Nama staf maksimal 120 karakter' });
    } else {
      data.name = name;
    }
  }

  if (!partial) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) {
      errors.push({ field: 'email', message: 'Email wajib diisi' });
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ field: 'email', message: 'Format email tidak valid' });
    } else {
      data.email = email;
    }
  }

  if (!partial || (body.password !== undefined && body.password !== '')) {
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) {
      errors.push({ field: 'password', message: 'Kata sandi staf minimal 8 karakter' });
    } else if (password.length > 72) {
      errors.push({ field: 'password', message: 'Kata sandi maksimal 72 karakter' });
    } else {
      data.password = password;
    }
  }

  if (body.is_active !== undefined) {
    data.is_active = parseBoolean(body.is_active, true);
  }

  if (errors.length > 0) {
    throw new AppError('Data akun staf tidak valid', 400, errors);
  }

  return data;
}
