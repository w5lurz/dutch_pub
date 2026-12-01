// A user muted a friend (`user_id` muted `muted_id`): no notifications for the friend's chat
// messages and invitations (friends.js, messages.js); everything else stays. Deleted with either
// account.
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const UserMute = sequelize.define(
        'user_mutes',
        {
            user_id: { type: DataTypes.INTEGER, allowNull: false },
            muted_id: { type: DataTypes.INTEGER, allowNull: false },
        },
        { timestamps: true, indexes: [{ unique: true, fields: ['user_id', 'muted_id'] }, { fields: ['muted_id'] }] },
    );

    return UserMute;
}
