export const AGE_RANGES = [
  '0-3 Tahun',
  '4-6 Tahun',
  '7-12 Tahun',
  '13+ Tahun',
  'Parenting & Umum',
];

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
