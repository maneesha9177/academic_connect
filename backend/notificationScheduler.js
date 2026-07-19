const { getDbConnection } = require('./db');

// In-memory state of the simulated clock (disabled by default — uses real system time)
let simulatedClock = {
  enabled: false,
  day: 'Monday',
  time: '08:00' // HH:MM format
};

// Map day index to String
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Returns the next day chronologically.
 * Loops naturally from Saturday -> Sunday -> Monday.
 */
function getNextDay(currentDay) {
  const currentIndex = DAYS.indexOf(currentDay);
  if (currentIndex === -1) return 'Monday';
  const nextIndex = (currentIndex + 1) % 7;
  return DAYS[nextIndex];
}

/**
 * Helper to convert HH:MM string to absolute minutes of the day.
 */
function timeToMinutes(timeStr) {
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Checks for notifications to fire based on day and time.
 * Writes triggers to trigger_history DB table to ensure single execution.
 * @param {string} day - e.g. 'Monday'
 * @param {string} time - e.g. '08:55' (24-hour)
 * @param {string} dateString - e.g. '2026-06-25' (real date, used for de-duplication)
 * @param {Function} broadcastFn - function(notification)
 */
async function checkNotifications(day, time, dateString, broadcastFn) {
  const db = await getDbConnection();

  try {
    const currMin = timeToMinutes(time);

    // Periodically clean up old triggers in database (older than 2 days) to avoid growth
    await db.run("DELETE FROM trigger_history WHERE triggered_at < datetime('now', '-2 days')");

    // 1. Morning Notification (Between 07:00 AM and 11:59 AM)
    if (currMin >= 7 * 60 && currMin < 12 * 60) {
      const triggerKey = simulatedClock.enabled
        ? `sim_morning_${day}`
        : `real_morning_${dateString}`;

      const isTriggered = await db.get("SELECT 1 FROM trigger_history WHERE trigger_key = ?", [triggerKey]);

      if (!isTriggered) {
        const sections = await db.all("SELECT DISTINCT branch, year, section FROM timetable");

        for (const sec of sections) {
          const classes = await db.all(
            "SELECT subject, start_time, faculty FROM timetable WHERE branch = ? AND year = ? AND section = ? AND day = ? ORDER BY start_time ASC",
            [sec.branch, sec.year, sec.section, day]
          );

          if (classes.length > 0) {
            const list = classes.map(c => `- ${c.start_time}: ${c.subject} (${c.faculty})`).join('\n');
            const message = `Today's Classes:\n${list}`;

            // Insert trigger key BEFORE broadcasting to prevent race conditions
            await db.run("INSERT OR IGNORE INTO trigger_history (trigger_key) VALUES (?)", [triggerKey]);

            broadcastFn({
              type: 'morning',
              title: `🌅 Morning Schedule - ${day} (${sec.branch} ${sec.year} Sec ${sec.section})`,
              message,
              branch: sec.branch,
              year: sec.year,
              section: sec.section,
              created_at: new Date().toISOString()
            });
          }
        }
      }
    }

    // 2. Night Notification (Between 07:00 PM and 11:59 PM)
    if (currMin >= 19 * 60 && currMin < 24 * 60) {
      const triggerKey = simulatedClock.enabled
        ? `sim_night_${day}`
        : `real_night_${dateString}`;

      const isTriggered = await db.get("SELECT 1 FROM trigger_history WHERE trigger_key = ?", [triggerKey]);

      if (!isTriggered) {
        const nextDay = getNextDay(day);
        const sections = await db.all("SELECT DISTINCT branch, year, section FROM timetable");

        for (const sec of sections) {
          const classes = await db.all(
            "SELECT subject, start_time, faculty FROM timetable WHERE branch = ? AND year = ? AND section = ? AND day = ? ORDER BY start_time ASC",
            [sec.branch, sec.year, sec.section, nextDay]
          );

          if (classes.length > 0) {
            const list = classes.map((c, idx) => `${idx + 1}. ${c.subject} (${c.start_time})`).join('\n');
            const firstClass = classes[0].start_time;
            const message = `Tomorrow's Classes:\n${list}\n\nFirst class starts at ${firstClass}`;

            await db.run("INSERT OR IGNORE INTO trigger_history (trigger_key) VALUES (?)", [triggerKey]);

            broadcastFn({
              type: 'night',
              title: `🌌 Tomorrow's Schedule - ${nextDay} (${sec.branch} ${sec.year} Sec ${sec.section})`,
              message,
              branch: sec.branch,
              year: sec.year,
              section: sec.section,
              created_at: new Date().toISOString()
            });
          }
        }
      }
    }

    // 3. Before-Class Notification (Fires 5 minutes prior to any lecture start time)
    // We scan for classes starting in the window [currMin, currMin + 5]
    const upcomingClasses = await db.all("SELECT * FROM timetable WHERE day = ?", [day]);

    for (const c of upcomingClasses) {
      const classStartMin = timeToMinutes(c.start_time);
      const diff = classStartMin - currMin;

      // If the class is starting in the next 5 minutes
      if (diff >= 0 && diff <= 5) {
        const triggerKey = simulatedClock.enabled
          ? `sim_beforeclass_${c.id}_${day}`
          : `real_beforeclass_${c.id}_${dateString}`;

        const isTriggered = await db.get("SELECT 1 FROM trigger_history WHERE trigger_key = ?", [triggerKey]);

        if (!isTriggered) {
          await db.run("INSERT OR IGNORE INTO trigger_history (trigger_key) VALUES (?)", [triggerKey]);

          broadcastFn({
            type: 'before_class',
            title: `⏳ Class starts in ${diff} mins (${c.branch} ${c.year} Sec ${c.section})`,
            message: `Next Class: ${c.subject}\nFaculty: ${c.faculty}\nStarts at ${c.start_time}`,
            branch: c.branch,
            year: c.year,
            section: c.section,
            created_at: new Date().toISOString()
          });
        }
      }
    }

    // 4. Due Tomorrow reminders (Fires at night check, 7:00 PM)
    if (currMin >= 19 * 60 && currMin < 24 * 60) {
      const nextDayName = getNextDay(day);

      let tomorrowDateStr = '';
      if (!simulatedClock.enabled) {
        const tomorrowDate = new Date();
        tomorrowDate.setDate(tomorrowDate.getDate() + 1);
        const y = tomorrowDate.getFullYear();
        const m = String(tomorrowDate.getMonth() + 1).padStart(2, '0');
        const d = String(tomorrowDate.getDate()).padStart(2, '0');
        tomorrowDateStr = `${y}-${m}-${d}`;
      }

      const triggerKey = simulatedClock.enabled
        ? `sim_due_tomorrow_${nextDayName}`
        : `real_due_tomorrow_${tomorrowDateStr}`;

      const isTriggered = await db.get("SELECT 1 FROM trigger_history WHERE trigger_key = ?", [triggerKey]);

      if (!isTriggered) {
        const sections = await db.all("SELECT DISTINCT branch, year, section FROM timetable");

        for (const sec of sections) {
          // Find materials due tomorrow
          let queryMaterials = "SELECT * FROM materials WHERE branch = ? AND year = ? AND section = ?";
          let paramsM = [sec.branch, sec.year, sec.section];
          if (simulatedClock.enabled) {
            queryMaterials += " AND (due_date = ? OR due_date LIKE ?)";
            paramsM.push(nextDayName, `%${nextDayName}%`);
          } else {
            queryMaterials += " AND due_date = ?";
            paramsM.push(tomorrowDateStr);
          }

          const dueMaterials = await db.all(queryMaterials, paramsM);

          // Find announcements due tomorrow
          let queryAnnouncements = "SELECT * FROM announcements WHERE (branch = ? OR branch = 'ALL') AND (year = ? OR year = 'ALL') AND (section = ? OR section = 'ALL')";
          let paramsA = [sec.branch, sec.year, sec.section];
          if (simulatedClock.enabled) {
            queryAnnouncements += " AND (due_date = ? OR due_date LIKE ?)";
            paramsA.push(nextDayName, `%${nextDayName}%`);
          } else {
            queryAnnouncements += " AND due_date = ?";
            paramsA.push(tomorrowDateStr);
          }

          const dueAnnouncements = await db.all(queryAnnouncements, paramsA);

          for (const m of dueMaterials) {
            const message = `⚠️ <b>Notes/Record Submission Reminder</b>\n\nSubject: ${m.subject}\nTitle: ${m.title}\nDue: Tomorrow (${m.due_date})`;
            await db.run("INSERT OR IGNORE INTO trigger_history (trigger_key) VALUES (?)", [triggerKey]);
            broadcastFn({
              type: 'announcement',
              title: `Submission Due Tomorrow: ${m.subject}`,
              message,
              branch: sec.branch,
              year: sec.year,
              section: sec.section,
              created_at: new Date().toISOString()
            });
          }

          for (const a of dueAnnouncements) {
            const message = `⚠️ <b>Deadline Reminder</b>\n\nAnnouncement: ${a.title}\nDetails: ${a.message}\nDue: Tomorrow (${a.due_date})`;
            await db.run("INSERT OR IGNORE INTO trigger_history (trigger_key) VALUES (?)", [triggerKey]);
            broadcastFn({
              type: 'announcement',
              title: `Deadline Tomorrow: ${a.title}`,
              message,
              branch: sec.branch,
              year: sec.year,
              section: sec.section,
              created_at: new Date().toISOString()
            });
          }
        }
      }
    }
  } catch (error) {
    console.error("Error in checkNotifications scheduler:", error);
  } finally {
    await db.close();
  }
}

module.exports = {
  simulatedClock,
  checkNotifications,
  getNextDay
};
