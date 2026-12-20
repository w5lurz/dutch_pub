import { Router } from 'express';

import { leaderBoard } from '../controllers/played_game.controller.js';

const router = Router();

router.get('/leaderboard', leaderBoard);

export default router;
