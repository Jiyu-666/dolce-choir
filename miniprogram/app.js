// 必须最先注入：vendor bundles 依赖的 Web 全局（structuredClone/TextEncoder/performance）
require('./vendor/shims/polyfill.js');
const branding = require('./config/branding.js');

App({
    globalData: {
        appName: branding.appName,
        branding,
    },
});
