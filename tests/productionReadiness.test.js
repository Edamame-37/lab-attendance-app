const { execFileSync } = require('node:child_process');
const path = require('node:path');

const evaluate = (payload) => {
  const scriptPath = path.resolve(__dirname, '../scripts/check-production-readiness.mjs');
  const moduleUrl = new URL(`file:///${scriptPath.replace(/\\/g, '/')}`).href;
  const source = `
    import { evaluateProductionReadiness } from ${JSON.stringify(moduleUrl)};
    process.stdout.write(JSON.stringify(evaluateProductionReadiness(${JSON.stringify(payload)})));
  `;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', source], { encoding: 'utf8' }));
};

describe('production readiness checker', () => {
  const appConfig = { expo: {
    scheme: 'ppk-mobile',
    android: { package: 'com.example.app' },
    ios: { bundleIdentifier: 'com.example.app' },
    extra: { eas: { projectId: 'project-id' } },
  } };
  const easConfig = { build: {
    development: { environment: 'development' },
    preview: { environment: 'preview' },
    production: { environment: 'production' },
  } };

  test('accepts complete structural EAS configuration', () => {
    expect(evaluate({ appConfig, easConfig, configOnly: true })).toMatchObject({ ready: true, errors: [] });
  });

  test('reports missing secrets without exposing values', () => {
    const result = evaluate({ appConfig, easConfig, clientEnv: {}, backendEnv: {} });
    expect(result.ready).toBe(false);
    expect(result.errors).toContain('client belum memiliki EXPO_PUBLIC_BACKEND_API_URL.');
    expect(result.errors).toContain('Backend belum memiliki Firebase Admin credential.');
  });

  test('accepts complete client and backend environment names', () => {
    const clientEnv = Object.fromEntries([
      'EXPO_PUBLIC_FIREBASE_API_KEY',
      'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
      'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
      'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
      'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
      'EXPO_PUBLIC_FIREBASE_APP_ID',
      'EXPO_PUBLIC_BACKEND_API_URL',
      'GOOGLE_MAPS_API_KEY',
    ].map((key) => [key, 'configured']));
    const backendEnv = {
      XENDIT_SECRET_KEY: 'configured',
      XENDIT_WEBHOOK_TOKEN: 'configured',
      FIREBASE_PROJECT_ID: 'configured',
      FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"configured"}',
    };
    expect(evaluate({ appConfig, easConfig, clientEnv, backendEnv })).toMatchObject({ ready: true });
  });
});
