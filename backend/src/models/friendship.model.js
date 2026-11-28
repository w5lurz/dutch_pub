// Friends between registered users: one row per pair, from the one who asked (`user_id`) to the
// other (`friend_id`). `accepted` false = a request waiting for an answer. A new table, so
// `sequelize.sync()` creates it on existing databases too.
import { DataTypes } from 'sequelize';

export default function (sequelize) {
    const Friendship = sequelize.define(
        'friendships',
        {
            user_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            friend_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            accepted: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
        },
        {
            timestamps: true,
            indexes: [{ unique: true, fields: ['user_id', 'friend_id'] }, { fields: ['friend_id'] }],
        },
    );

    return Friendship;
}
