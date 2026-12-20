import Sequelize from 'sequelize';

import dbConfig from '../config/db.config.js';
import User from './user.model.js';
import PlayedGame from './played_game.model.js';
import UserProfile from './user_profile.model.js';
import RefreshToken from './refresh_token.model.js';
import GameSnapshot from './game_snapshot.model.js';
import PushToken from './push_token.model.js';
import PasswordReset from './password_reset.model.js';
import Friendship from './friendship.model.js';
import DirectMessage from './direct_message.model.js';
import UserBlock from './user_block.model.js';
import Report from './report.model.js';
import Warning from './warning.model.js';
import UserMute from './user_mute.model.js';
import UserItem from './user_item.model.js';
import OneTimeTask from './one_time_task.model.js';
const { DB, PORT, USER, PASSWORD, HOST, SOCKET_PATH, dialect: _dialect, pool: _pool, reconnect } = dbConfig;

const sequelize = new Sequelize(DB, USER, PASSWORD, {
    // DB_SOCKET_PATH (a Unix socket, e.g. Cloud SQL's /cloudsql/<instance>) wins over DB_HOST / DB_PORT.
    host: SOCKET_PATH || HOST,
    dialect: _dialect,
    port: PORT,
    reconnect,
    // SQL logging would put emails, password hashes and tokens into the logs: only on request.
    logging: process.env.DB_LOG === '1' ? console.log : false,
    ...(SOCKET_PATH && {
        dialectOptions: {
            socketPath: SOCKET_PATH,
        },
    }),
    pool: {
        max: _pool.max,
        min: _pool.min,
        acquire: _pool.acquire,
        idle: _pool.idle,
    },
});

const db = {};

db.Sequelize = Sequelize;
db.sequelize = sequelize;

db.user = User(sequelize, Sequelize);
db.played_game = PlayedGame(sequelize, Sequelize);
db.user_profile = UserProfile(sequelize, Sequelize);
db.refresh_token = RefreshToken(sequelize, Sequelize);
db.game_snapshot = GameSnapshot(sequelize, Sequelize);
db.push_token = PushToken(sequelize, Sequelize);
db.password_reset = PasswordReset(sequelize, Sequelize);
db.friendship = Friendship(sequelize, Sequelize);
db.direct_message = DirectMessage(sequelize, Sequelize);
db.user_block = UserBlock(sequelize, Sequelize);
db.report = Report(sequelize, Sequelize);
db.warning = Warning(sequelize, Sequelize);
db.user_mute = UserMute(sequelize, Sequelize);
db.user_item = UserItem(sequelize, Sequelize);
db.one_time_task = OneTimeTask(sequelize, Sequelize);

export default db;
