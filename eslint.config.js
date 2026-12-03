// Optional developer tooling. Run once: npm install   then: npm run lint
const node = {process: 'readonly', console: 'readonly', fetch: 'readonly', URL: 'readonly', Buffer: 'readonly', setInterval: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', AbortSignal: 'readonly', Blob: 'readonly', URLSearchParams: 'readonly', setImmediate: 'readonly', performance: 'readonly', Response: 'readonly'};
const browser = {window: 'readonly', document: 'readonly', location: 'readonly', navigator: 'readonly', sessionStorage: 'readonly', Notification: 'readonly', FormData: 'readonly', Blob: 'readonly', fetch: 'readonly', setTimeout: 'readonly', setInterval: 'readonly', clearTimeout: 'readonly', atob: 'readonly', confirm: 'readonly', caches: 'readonly', clients: 'readonly', self: 'readonly', URL: 'readonly', Uint8Array: 'readonly', console: 'readonly', localStorage: 'readonly', addEventListener: 'readonly', alert: 'readonly', prompt: 'readonly', CWA: 'readonly'};
export default [
  {files: ['**/*.js', '**/*.mjs'], languageOptions: {ecmaVersion: 2024, sourceType: 'module', globals: node},
    rules: {'no-undef': 'error', 'no-unreachable': 'error', 'no-dupe-keys': 'error', 'no-unused-vars': ['warn', {args: 'none'}], eqeqeq: ['warn', 'smart'], 'no-var': 'error', 'prefer-const': 'warn'}},
  {files: ['public/**/*.js'], languageOptions: {sourceType: 'script', globals: browser}}
];
