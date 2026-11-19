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
  ['RecipientDrafts', 'editingAt', 'DATETIME NULL DEFAULT NULL'],
  ['Recipients', 'comment', 'TEXT NULL']
];

const columnType = async (table, column) => {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(:table) AND LOWER(COLUMN_NAME) = LOWER(:column)`,
    { replacements: { table, column } }
  );
  return String(rows?.[0]?.t || 'int').toUpperCase();
};

const extraCrgDdl = (recipientIdType, crgIdType) => `
CREATE TABLE IF NOT EXISTS \`CRGRecipientExtra\` (
  \`idRecipient\` ${recipientIdType} NOT NULL,
  \`idCRG\` ${crgIdType} NOT NULL,
  \`position\` SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`idRecipient\`, \`idCRG\`),
  KEY \`crgx_crg\` (\`idCRG\`),
  CONSTRAINT \`crgx_recipient_fk\` FOREIGN KEY (\`idRecipient\`) REFERENCES \`Recipients\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`crgx_crg_fk\` FOREIGN KEY (\`idCRG\`) REFERENCES \`CRG\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
`;

async function run() {
  try {
    await sequelize.authenticate();
    console.log('DB connected. Поворот сканов, иностранные свидетельства, занятость черновиков, комментарий и несколько ЦРГ...');

    for (const [table, column, definition] of COLUMNS) {
      if (await columnExists(table, column)) {
        console.log(`  = ${table}.${column} уже есть`);
      } else {
        await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        console.log(`  ✓ ${table}.${column} добавлен`);
      }
    }

    const recipientIdType = await columnType('Recipients', 'id');
    const crgIdType = await columnType('CRG', 'id');
    await sequelize.query(extraCrgDdl(recipientIdType, crgIdType));
    console.log(`  ✓ таблица CRGRecipientExtra на месте (idRecipient ${recipientIdType}, idCRG ${crgIdType})`);

    console.log('Готово.');
    process.exit(0);
  } catch (err) {
    console.error('Ошибка миграции:', err.message);
    process.exit(1);
  }
}

run();
