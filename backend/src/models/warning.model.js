// Warnings the moderator gave a registered user for breaking the chat rules (scripts/moderate.mjs
// warn). The app shows each one until the user taps "I understand" (`seen_at`). Kept while the
// account exists (they count towards a suspension), deleted with it.
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const Warning = sequelize.define(
        'warnings',
        {
            user_id: { type: DataTypes.INTEGER, allowNull: false },
            // One of REPORT_REASONS (reports.js).
            reason: { type: DataTypes.STRING(16), allowNull: false },
            // The moderator's words to the user (optional).
            note: { type: DataTypes.STRING(500), allowNull: true },
            seen_at: { type: DataTypes.DATE, allowNull: true },
        },
        { timestamps: true, indexes: [{ fields: ['user_id'] }] },
    );

    return Warning;
}
