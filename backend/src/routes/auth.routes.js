import { Router } from 'express';

import { checkDuplicateUsernameOrEmail } from '../middleware/verifySignUp.js';
import { addGuest, loginUser, logOut, refreshSession, signUp } from '../controllers/auth.controller.js';
import { setMyAvatar } from '../controllers/avatar.controller.js';
import { googleLink, googleRegister, googleSignIn } from '../controllers/google.controller.js';
import { verifyToken } from '../middleware/authJwt.js';
import { authLimits } from '../rateLimit.js';

const router = Router();

router.post('/signup', [authLimits.signup, checkDuplicateUsernameOrEmail], signUp);

router.post('/login', [authLimits.loginPerAddress, authLimits.loginPerAccount], loginUser);

router.post('/add-guest', [authLimits.guest], addGuest);

// "Continue with Google" (google.controller.js): body `{ idToken }` (+ `{ username, ageConfirmed }`
// to create an account, + `{ username, password }` to connect an existing one).
router.post('/google', [authLimits.google], googleSignIn);
router.post('/google/register', [authLimits.signup], googleRegister);
router.post('/google/link', [authLimits.loginPerAddress, authLimits.loginPerAccount], googleLink);

// Body `{ refreshToken }`: new access + refresh token (the old refresh token stops working).
router.post('/refresh', [authLimits.refresh], refreshSession);

// Body `{ refreshToken }`: revokes it.
router.post('/logout', logOut);

// Body `{ avatar: <id from AVATAR_IDS> | null }`; logged-in (non-guest) users only.
router.put('/me/avatar', [verifyToken], setMyAvatar);
router.patch('/me/avatar', [verifyToken], setMyAvatar);

export default router;
