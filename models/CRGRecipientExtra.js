import { DataTypes } from '@sequelize/core';
import sequelize from '../config/database.js';

const CRGRecipientExtra = sequelize.define('CRGRecipientExtra', {
  idRecipient: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
  idCRG: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
  position: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 }
}, {
  tableName: 'CRGRecipientExtra',
  timestamps: false
});

export default CRGRecipientExtra;
