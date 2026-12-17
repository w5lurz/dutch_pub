// Extends app.json. Push notifications on Android need Firebase's google-services.json, which is
// not committed: locally it sits next to this file; on EAS it comes from the file environment
// variable GOOGLE_SERVICES_JSON. Without it the app builds and runs, only without notifications.
const fs = require('node:fs');
const path = require('node:path');

// "Continue with Google" (@react-native-google-signin/google-signin): Android needs nothing here (the
// app passes the Web client ID at runtime, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID). iOS (not released yet)
// needs the iOS client's reversed ID as a URL scheme: GOOGLE_IOS_URL_SCHEME
// (com.googleusercontent.apps.<...>), set only for iOS builds; without it the plugin stays as in app.json.
const GOOGLE_SIGN_IN = '@react-native-google-signin/google-signin';

module.exports = ({ config }) => {
    const local = path.join(__dirname, 'google-services.json');
    const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? './google-services.json' : undefined);
    const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
    const plugins = iosUrlScheme ? config.plugins.map(plugin => (plugin === GOOGLE_SIGN_IN ? [GOOGLE_SIGN_IN, { iosUrlScheme }] : plugin)) : config.plugins;
    return { ...config, plugins, ...(googleServicesFile && { android: { ...config.android, googleServicesFile } }) };
};
