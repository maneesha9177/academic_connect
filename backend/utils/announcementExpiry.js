function parseAnnouncementExpiryDate(announcement, now = new Date()) {
  const createdAt = new Date(announcement?.created_at || now);
  const defaultExpiry = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);

  if (!announcement?.due_date) {
    return defaultExpiry;
  }

  const rawValue = String(announcement.due_date).trim();
  if (!rawValue) {
    return defaultExpiry;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
    const [year, month, day] = rawValue.split('-').map(Number);
    return new Date(year, month - 1, day, 23, 59, 59, 999);
  }

  const parsed = new Date(rawValue);
  return Number.isNaN(parsed.getTime()) ? defaultExpiry : parsed;
}

function isAnnouncementExpired(announcement, now = new Date()) {
  if (!announcement) return true;
  const expiryDate = parseAnnouncementExpiryDate(announcement, now);
  return now > expiryDate;
}

module.exports = {
  parseAnnouncementExpiryDate,
  isAnnouncementExpired,
};
