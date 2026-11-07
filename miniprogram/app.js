const branding = require('./config/branding.js');

App({
    globalData: {
        appName: branding.appName,
        branding,
    },
});
