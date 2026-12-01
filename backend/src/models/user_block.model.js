// Registered users who blocked another one (`user_id` blocked `blocked_id`): no friendship, no
// friend requests, no chat messages between them (friends.js). Deleted with either account.
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const UserBlock = sequelize.define(
        'user_blocks',
        {
            user_id: { type: DataTypes.INTEGER, allowNull: false },
            blocked_id: { type: DataTypes.INTEGER, allowNull: false },
        },
        { timestamps: true, indexes: [{ unique: true, fields: ['user_id', 'blocked_id'] }, { fields: ['blocked_id'] }] },
    );

    return UserBlock;
}
