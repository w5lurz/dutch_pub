import { Router } from 'express';

import { allAccess, deleteMe, deletePushToken, setPushToken, userBoard } from '../controllers/user.controller.js';
import { connectGoogle } from '../controllers/google.controller.js';
import { getMyLooks, setMyLooks } from '../controllers/looks.controller.js';
import { verifyToken } from '../middleware/authJwt.js';
import { authLimits } from '../rateLimit.js';

const router = Router();

router.get('/all', [verifyToken], allAccess);

router.get('/user', [verifyToken], userBoard);

// Body `{ password }`: deletes the account (registered users).
router.delete('/me', [verifyToken, authLimits.deletePerAccount], deleteMe);

// Body `{ idToken }`: connects that Google account to the logged-in account (google.controller.js).
// Limited like "Continue with Google": each try asks Google's keys about a token.
router.post('/me/google', [verifyToken, authLimits.google], connectGoogle);

// Body `{ token }` (Expo push token): notifications on / off for this phone.
router.put('/me/push-token', [verifyToken], setPushToken);
router.delete('/me/push-token', deletePushToken);

// Looks (looks.controller.js): GET the chosen table skin / card back and what is unlocked;
// PUT `{ tableSkin?, cardBack? }` (null: the default) to choose one.
router.get('/me/looks', [verifyToken], getMyLooks);
router.put('/me/looks', [verifyToken], setMyLooks);

export default router;
