/**
 * Menyamarkan nama pelanggan di ulasan publik: "Siti Aisyah Putri" -> "Siti A."
 */
export function maskReviewerName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Pembeli';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

/**
 * Meringkas daftar rating menjadi rata-rata, jumlah, dan sebaran bintang 1-5.
 */
export function summarizeRatings(ratings) {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  let count = 0;

  for (const raw of ratings) {
    const rating = Number(raw);
    if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
      distribution[rating] += 1;
      sum += rating;
      count += 1;
    }
  }

  return {
    count,
    average: count === 0 ? 0 : Math.round((sum / count) * 10) / 10,
    distribution,
  };
}
