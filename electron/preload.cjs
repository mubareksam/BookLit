'use strict';

// Minimal, explicit bridge. No Node APIs are exposed to the page.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('booklitDesktop', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    app: process.env.npm_package_version || '',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
});
