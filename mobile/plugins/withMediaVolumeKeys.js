// Android: the volume keys change the media volume while the app is open, as in other games (the
// game's sounds play at the media volume, see src/lib/sounds.ts). Without it they changed the
// ringer volume whenever no sound was playing at that moment, which is nearly always.
// Sets the activity's volume control stream in MainActivity.onCreate, after super.onCreate.
const { withMainActivity } = require('expo/config-plugins');

const LINE = 'volumeControlStream = android.media.AudioManager.STREAM_MUSIC';

/** MainActivity.kt's source with the line added after `super.onCreate(...)` (once). */
const addVolumeControl = source => {
    if (source.includes(LINE)) return source;
    const superOnCreate = /^(\s*)super\.onCreate\([^)]*\)\s*$/m;
    if (!superOnCreate.test(source)) throw new Error('withMediaVolumeKeys: no super.onCreate(...) in MainActivity');
    return source.replace(superOnCreate, (match, indent) => `${match}\n${indent}${LINE}`);
};

module.exports = function withMediaVolumeKeys(config) {
    return withMainActivity(config, activity => {
        if (activity.modResults.language !== 'kt') throw new Error('withMediaVolumeKeys: MainActivity is not Kotlin');
        activity.modResults.contents = addVolumeControl(activity.modResults.contents);
        return activity;
    });
};
module.exports.addVolumeControl = addVolumeControl;
