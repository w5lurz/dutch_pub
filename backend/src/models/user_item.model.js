// The looks a user owns for good, whatever the unlock rules say (packages/shared looks.ts,
// `LooksProgress.owned`). One row per user and look.
import { DataTypes as _DataTypes } from 'sequelize';
const DataTypes = _DataTypes;

export default function (sequelize, Sequelize) {
    const UserItem = sequelize.define(
        'user_items',
        {
            user_id: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
            // A `LookItemId`: `table:<skin>` or `back:<card back>`.
            item: {
                type: DataTypes.STRING(48),
                allowNull: false,
            },
            // Where it came from: 'closed-test' (closedTestLooks.js); purchases will add theirs.
            source: {
                type: DataTypes.STRING(32),
                allowNull: false,
            },
        },
        {
            timestamps: true,
            indexes: [{ unique: true, fields: ['user_id', 'item'], name: 'user_items_user_item_unique' }],
        },
    );

    return UserItem;
}
