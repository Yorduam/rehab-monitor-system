import { sequelize } from '../models/index.js';

const columnExists = async (table, column) => {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(:table) AND LOWER(COLUMN_NAME) = LOWER(:column)`,
    { replacements: { table, column } }
  );
  return Number(rows?.[0]?.c || 0) > 0;
};

const COLUMNS = [
  ['RecipientScanDocs', 'rotation', 'SMALLINT NOT NULL DEFAULT 0'],
  ['RecipientDocs', 'docForeign', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `docType`'],
  ['RecipientDrafts', 'editingBy', 'INT NULL DEFAULT NULL'],
  ['RecipientDrafts', 'editingByName', 'VARCHAR(150) NULL DEFAULT NULL'],
  ['RecipientDrafts', 'editingAt', 'DATETIME NULL DEFAULT NULL']
];

async function run() {
  try {
    await sequelize.authenticate();
    console.log('DB connected. Поворот сканов, иностранные свидетельства, занятость черновиков...');

    for (const [table, column, definition] of COLUMNS) {
      if (await columnExists(table, column)) {
        console.log(`  = ${table}.${column} уже есть`);
      } else {
        await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        console.log(`  ✓ ${table}.${column} добавлен`);
      }
    }

    console.log('Готово.');
    process.exit(0);
  } catch (err) {
    console.error('Ошибка миграции:', err.message);
    process.exit(1);
  }
}

run();
