import { sequelize } from '../models/index.js';

const scalar = async (sql, replacements) => {
  const [rows] = await sequelize.query(sql, { replacements });
  return rows?.[0] ? Object.values(rows[0])[0] : null;
};

const sessionsDdl = (userIdType) => `
CREATE TABLE IF NOT EXISTS \`UserSessions\` (
  \`id\` CHAR(43) NOT NULL,
  \`userId\` ${userIdType} NOT NULL,
  \`mfa\` TINYINT(1) NOT NULL DEFAULT 0,
  \`createdAt\` DATETIME NOT NULL,
  \`lastSeenAt\` DATETIME NOT NULL,
  \`expiresAt\` DATETIME NOT NULL,
  \`revokedAt\` DATETIME NULL,
  \`revokeReason\` VARCHAR(20) NULL,
  \`ip\` VARCHAR(64) NULL,
  \`userAgent\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  KEY \`us_user_revoked\` (\`userId\`, \`revokedAt\`),
  KEY \`us_expires\` (\`expiresAt\`),
  CONSTRAINT \`us_user_fk\` FOREIGN KEY (\`userId\`) REFERENCES \`Users\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
`;

async function run() {
  try {
    await sequelize.authenticate();
    console.log('DB connected. Миграция сессий...');
    const userIdType = String(await scalar(
      `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND COLUMN_NAME = 'id'`
    ) || 'INT').toUpperCase();
    await sequelize.query(sessionsDdl(userIdType));
    console.log(`  ✓ таблица UserSessions на месте (userId ${userIdType})`);
    console.log('Готово. Все, кто был в системе до миграции, войдут заново.');
    process.exit(0);
  } catch (err) {
    console.error('Ошибка миграции:', err.message);
    process.exit(1);
  }
}

run();
