// Players reported for breaking the chat rules (reports.js), with the chat messages around it at
// that moment, for the moderator (scripts/moderate.mjs). Kept REPORT_DAYS (365) days.
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const Report = sequelize.define(
        'reports',
        {
            reporter: { type: DataTypes.STRING, allowNull: false },
            reported: { type: DataTypes.STRING, allowNull: false },
            // 'chat' (between friends) or 'game' (a table's chat).
            context: { type: DataTypes.STRING(16), allowNull: false },
            reason: { type: DataTypes.STRING(16), allowNull: false },
            note: { type: DataTypes.STRING(500), allowNull: true },
            // JSON: [{ from, text, at }], the latest messages of that chat.
            messages: { type: DataTypes.TEXT, allowNull: false },
            // 'open' until the moderator resolves it.
            status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'open' },
        },
        { timestamps: true, indexes: [{ fields: ['status'] }, { fields: ['createdAt'] }] },
    );

    return Report;
}
