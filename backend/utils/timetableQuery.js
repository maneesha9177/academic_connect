function buildTimetableQuery({ branch, year, section, day }) {
  let query = 'SELECT * FROM timetable WHERE 1=1';
  const params = [];

  if (branch && branch !== 'ALL') {
    query += ' AND branch = ?';
    params.push(branch);
  }
  if (year && year !== 'ALL') {
    query += " AND (year = ? OR year = 'ALL')";
    params.push(year);
  }
  if (section && section !== 'ALL') {
    query += " AND (section = ? OR section = 'ALL')";
    params.push(section);
  }
  if (day) {
    query += ' AND day = ?';
    params.push(day);
  }

  query += ` ORDER BY CASE day
    WHEN 'Monday' THEN 1
    WHEN 'Tuesday' THEN 2
    WHEN 'Wednesday' THEN 3
    WHEN 'Thursday' THEN 4
    WHEN 'Friday' THEN 5
    ELSE 6 END, start_time ASC`;

  return { query, params };
}

function sortAndDeduplicateTimetableRows(rows, { branch, year, section }) {
  const hasSpecificScope = [branch, year, section]
    .every(scope => scope && scope !== 'ALL');
  let timetable = rows;

  if (hasSpecificScope) {
    const uniqueSlots = {};
    for (const slot of rows) {
      const key = `${slot.day}_${slot.start_time}`;
      const existing = uniqueSlots[key];
      if (!existing) {
        uniqueSlots[key] = slot;
      } else {
        const existingIsAll = existing.year === 'ALL' || existing.section === 'ALL';
        const currentIsAll = slot.year === 'ALL' || slot.section === 'ALL';
        if (existingIsAll && !currentIsAll) {
          uniqueSlots[key] = slot;
        }
      }
    }
    timetable = Object.values(uniqueSlots);
  }

  return timetable.sort((a, b) => {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayDiff = days.indexOf(a.day) - days.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;
    return a.start_time.localeCompare(b.start_time);
  });
}

module.exports = {
  buildTimetableQuery,
  sortAndDeduplicateTimetableRows
};
