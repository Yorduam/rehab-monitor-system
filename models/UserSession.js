import { DataTypes } from '@sequelize/core';
import sequelize from '../config/database.js';

const UserSession = sequelize.define('UserSession', {
  id: { type: DataTypes.CHAR(43), primaryKey: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  mfa: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  createdAt: { type: DataTypes.DATE, allowNull: false },
  lastSeenAt: { type: DataTypes.DATE, allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
  revokedAt: { type: DataTypes.DATE, allowNull: true },
  revokeReason: { type: DataTypes.STRING(20), allowNull: true },
  ip: { type: DataTypes.STRING(64), allowNull: true },
  userAgent: { type: DataTypes.STRING(255), allowNull: true }
}, {
  tableName: 'UserSessions',
  timestamps: false,
  indexes: [
    { name: 'us_user_revoked', fields: ['userId', 'revokedAt'] },
    { name: 'us_expires', fields: ['expiresAt'] }
  ]
});

export default UserSession;
