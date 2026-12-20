// Jobs the server does once in the life of a database: a row says the job was done (`createdAt`:
// when). The row is written in the same transaction as the job itself.
import { DataTypes as _DataTypes } from 'sequelize';
const DataTypes = _DataTypes;

export default function (sequelize, Sequelize) {
    const OneTimeTask = sequelize.define(
        'one_time_tasks',
        {
            name: {
                type: DataTypes.STRING(64),
                primaryKey: true,
                allowNull: false,
            },
        },
        { timestamps: true },
    );

    return OneTimeTask;
}
