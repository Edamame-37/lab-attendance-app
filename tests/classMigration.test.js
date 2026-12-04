const { execFileSync } = require('node:child_process');
const path = require('node:path');

describe('class migration planner', () => {
  test('creates missing classes and links legacy sessions deterministically', () => {
    const scriptPath = path.resolve(__dirname, '../scripts/backfill-classes-and-session-links.mjs');
    const source = `
      import { buildClassMigrationPlan } from ${JSON.stringify(new URL(`file:///${scriptPath.replace(/\\/g, '/')}`).href)};
      const plan = buildClassMigrationPlan({
        users: [{ kelas: 'ti-3a' }],
        sessions: [{ id: 's1', kelas: 'TI-3A' }, { id: 's2', kelas: 'B', classId: 'b' }],
        existingClasses: [{ id: 'b' }]
      });
      process.stdout.write(JSON.stringify(plan));
    `;
    const output = execFileSync(process.execPath, ['--input-type=module', '--eval', source], { encoding: 'utf8' });
    const plan = JSON.parse(output);
    expect(plan.classesToCreate).toEqual([{ id: 'ti-3a', code: 'TI-3A', name: 'Kelas TI-3A' }]);
    expect(plan.sessionsToUpdate).toEqual([
      expect.objectContaining({ id: 's1', expectedClassId: 'ti-3a' }),
    ]);
  });
});
