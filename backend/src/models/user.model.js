// See https://sequelize.org/master/manual/model-basics.html
// for more of what you can do here.
import { DataTypes as _DataTypes } from 'sequelize';
const DataTypes = _DataTypes;

export default function (sequelize, Sequelize) {
    const User = sequelize.define('users', {
        username: {
            type: DataTypes.STRING,
            allowNull: false,
            // New databases only: sync() doesn't change an existing table (see the security notes).
            unique: true,
        },
        email: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true,
        },
        // A bcrypt hash; null for accounts made with Google (they sign in only with it).
        // Older databases drop the NOT NULL in models/upgrade.js.
        password: {
            type: DataTypes.STRING,
            allowNull: true,
        },
        // The Google account (its `sub`, which never changes) that signs in to this account
        // (googleAuth.js); null = none. Older databases get it from models/upgrade.js.
        google_id: {
            type: DataTypes.STRING,
            allowNull: true,
            unique: true,
        },
        // Set by the moderator (scripts/moderate.mjs) for breaking the chat rules: no logging in.
        // Added after the table: older databases get it from models/upgrade.js.
        banned_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },
        // When the user confirmed at signup that they are at least MIN_AGE (16) years old.
        age_confirmed_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },
        // Suspended for a while (scripts/moderate.mjs suspend): no logging in until then.
        suspended_until: {
            type: DataTypes.DATE,
            allowNull: true,
        },
    });

    return User;
}
