const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAnnouncementExpiryDate, isAnnouncementExpired } = require('../utils/announcementExpiry');

test('uses a 24-hour expiry when no due date is provided', () => {
  const createdAt = new Date('2026-07-15T10:00:00.000Z');
  const now = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000 + 1000);
  const announcement = { created_at: createdAt.toISOString() };

  const expiryDate = parseAnnouncementExpiryDate(announcement, createdAt);
  assert.equal(expiryDate.getTime(), new Date(createdAt.getTime() + 24 * 60 * 60 * 1000).getTime());
  assert.equal(isAnnouncementExpired(announcement, now), true);
});

test('uses the end of the provided due date when a due date is present', () => {
  const createdAt = new Date('2026-07-10T09:00:00.000Z');
  const announcement = { created_at: createdAt.toISOString(), due_date: '2026-07-15' };

  const expiryDate = parseAnnouncementExpiryDate(announcement, createdAt);
  assert.equal(expiryDate.getTime(), new Date(2026, 6, 15, 23, 59, 59, 999).getTime());
  assert.equal(isAnnouncementExpired(announcement, new Date(2026, 6, 15, 23, 59, 58, 999)), false);
  assert.equal(isAnnouncementExpired(announcement, new Date(2026, 6, 16, 0, 0, 0, 0)), true);
});
