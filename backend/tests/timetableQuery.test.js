const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildTimetableQuery,
  sortAndDeduplicateTimetableRows
} = require('../utils/timetableQuery');

test('ALL timetable filters include rows with specific class scopes', () => {
  const { query, params } = buildTimetableQuery({
    branch: 'AI&DS',
    year: 'ALL',
    section: 'ALL'
  });

  assert.match(query, /branch = \?/);
  assert.doesNotMatch(query, /year = 'ALL'/);
  assert.doesNotMatch(query, /section = 'ALL'/);
  assert.deepEqual(params, ['AI&DS']);
});

test('all-scope views preserve same-time classes from different sections', () => {
  const rows = [
    { id: 1, branch: 'AI&DS', year: '2nd', section: 'A', day: 'Monday', start_time: '09:00' },
    { id: 2, branch: 'AI&DS', year: '3rd', section: 'B', day: 'Monday', start_time: '09:00' }
  ];

  assert.deepEqual(
    sortAndDeduplicateTimetableRows(rows, { branch: 'AI&DS', year: 'ALL', section: 'ALL' }),
    rows
  );
});

test('specific-scope views prefer class rows to legacy ALL rows', () => {
  const rows = [
    { id: 1, year: 'ALL', section: 'ALL', day: 'Monday', start_time: '09:00' },
    { id: 2, year: '3rd', section: 'A', day: 'Monday', start_time: '09:00' }
  ];

  const result = sortAndDeduplicateTimetableRows(rows, {
    branch: 'AI&DS',
    year: '3rd',
    section: 'A'
  });

  assert.deepEqual(result.map(row => row.id), [2]);
});
