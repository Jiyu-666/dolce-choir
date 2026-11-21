// 必须最先注入：vendor bundles 依赖的 Web 全局（structuredClone/TextEncoder/performance）
require('./vendor/shims/polyfill.js');
const defaults = require('./config/branding.js');
const language = typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo().language : '';
const branding = /^en\b/i.test(language || '') ? {
    ...defaults,
    home: defaults.en.home,
    practice: { ...defaults.practice, ...defaults.en.practice },
    scorePage: { ...defaults.scorePage, ...defaults.en.scorePage },
} : defaults;

App({
    globalData: {
        appName: branding.appName,
        branding,
    },
});
