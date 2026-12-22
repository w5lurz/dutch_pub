import { useEffect } from 'react';

import { useSession } from '@/features/auth';

/** Loads the logged-in user from the stored token once, on app start. */
export function RestoreSession() {
    const { restoreSession } = useSession();
    useEffect(() => {
        restoreSession();
    }, [restoreSession]);
    return null;
}
