// Chat messages between two friends (messages.js). Kept for MESSAGE_DAYS (30) days, deleted
// with either account. `read_at`: when the recipient opened the chat (null = unread).
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const DirectMessage = sequelize.define(
        'direct_messages',
        {
            from_id: { type: DataTypes.INTEGER, allowNull: false },
            to_id: { type: DataTypes.INTEGER, allowNull: false },
            text: { type: DataTypes.STRING(500), allowNull: false },
            read_at: { type: DataTypes.DATE, allowNull: true },
        },
        {
            timestamps: true,
            indexes: [{ fields: ['from_id', 'to_id', 'createdAt'] }, { fields: ['to_id', 'read_at'] }, { fields: ['createdAt'] }],
        },
    );

    return DirectMessage;
}
