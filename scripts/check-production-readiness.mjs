import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const readEnvFile = (filePath) => {
  if (!fs.existsSync(filePath)) return {};
  return Object.fromEntries(
    fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const [key, ...valueParts] = line.split('=');
        return [key.trim(), valueParts.join('=').trim().replace(/^['"]|['"]$/g, '')];
      }),
  );
};

const hasValue = (source, key) => Boolean(String(source[key] ?? '').trim());

export const evaluateProductionReadiness = ({
  clientEnv = {},
  backendEnv = {},
  appConfig = {},
  easConfig = {},
  configOnly = false,
} = {}) => {
  const errors = [];
  const checks = [];
  const requireValue = (source, key, scope) => {
    const passed = hasValue(source, key);
    checks.push({ name: `${scope}:${key}`, passed });
    if (!passed) errors.push(`${scope} belum memiliki ${key}.`);
  };

  const expo = appConfig.expo || {};
  const structuralChecks = [
    ['Expo projectId', expo.extra?.eas?.projectId],
    ['Android package', expo.android?.package],
    ['iOS bundleIdentifier', expo.ios?.bundleIdentifier],
    ['URL scheme', expo.scheme],
  ];
  structuralChecks.forEach(([name, value]) => {
    const passed = Boolean(value);
    checks.push({ name, passed });
    if (!passed) errors.push(`${name} belum dikonfigurasi.`);
  });
  for (const profile of ['development', 'preview', 'production']) {
    const passed = easConfig.build?.[profile]?.environment === profile;
    checks.push({ name: `EAS environment:${profile}`, passed });
    if (!passed) errors.push(`Profil EAS ${profile} harus memakai environment ${profile}.`);
  }

  if (!configOnly) {
    [
      'EXPO_PUBLIC_FIREBASE_API_KEY',
      'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
      'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
      'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
      'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
      'EXPO_PUBLIC_FIREBASE_APP_ID',
      'EXPO_PUBLIC_BACKEND_API_URL',
      'GOOGLE_MAPS_API_KEY',
    ].forEach((key) => requireValue(clientEnv, key, 'client'));
    ['XENDIT_SECRET_KEY', 'XENDIT_WEBHOOK_TOKEN', 'FIREBASE_PROJECT_ID']
      .forEach((key) => requireValue(backendEnv, key, 'backend'));
    const hasAdminCredential = hasValue(backendEnv, 'GOOGLE_APPLICATION_CREDENTIALS') ||
      hasValue(backendEnv, 'FIREBASE_SERVICE_ACCOUNT_JSON');
    checks.push({ name: 'backend:Firebase Admin credential', passed: hasAdminCredential });
    if (!hasAdminCredential) errors.push('Backend belum memiliki Firebase Admin credential.');
  }

  return { ready: errors.length === 0, errors, checks };
};

export function runProductionReadinessCheck({ configOnly = false } = {}) {
  const clientEnv = { ...readEnvFile('.env'), ...process.env };
  const backendEnv = { ...readEnvFile('backend/.env'), ...process.env };
  const appConfig = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  const easConfig = JSON.parse(fs.readFileSync('eas.json', 'utf8'));
  const result = evaluateProductionReadiness({ clientEnv, backendEnv, appConfig, easConfig, configOnly });
  result.checks.forEach((check) => console.log(`${check.passed ? '[OK]' : '[MISSING]'} ${check.name}`));
  if (!result.ready) {
    console.error(`Production readiness gagal dengan ${result.errors.length} masalah konfigurasi.`);
    result.errors.forEach((error) => console.error(`- ${error}`));
    process.exitCode = 1;
  } else {
    console.log('Production readiness check lulus.');
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runProductionReadinessCheck({ configOnly: process.argv.includes('--config-only') });
}
