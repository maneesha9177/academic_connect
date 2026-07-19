const { getDbConnection } = require('./db');
(async () => {
  const db = await getDbConnection();
  const row = await db.get("SELECT student_id, name, email, role, branch, year, section FROM students WHERE role='admin' OR role='class_leader' ORDER BY student_id LIMIT 1");
  console.log(JSON.stringify(row, null, 2));
  await db.close();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
