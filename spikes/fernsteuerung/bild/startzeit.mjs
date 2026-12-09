// Startzeit einer Shell über die mitgelieferte ConPTY mit und ohne Antwort auf DA1 (Ticket 59, Anfragen).
// Aufruf: node startzeit.mjs [Wiederholungen]
// Misst die Zeit vom Start bis zum Ende eines kurzen Befehls (cmd /c, PowerShell -Command, bash -c).
import { Session, PROGRAMS, cleanEnv, workDirs, sleep } from './lib.mjs';

const reps = Number(process.argv[2] || 3);
const dirs = workDirs('startzeit');
const env = cleanEnv({ APPDATA: dirs.appdata, LOCALAPPDATA: dirs.localappdata, USERPROFILE: dirs.home, HOME: dirs.home });
const progs = {
  cmd: [PROGRAMS.cmd(), ['/c', 'echo bereit']],
  powershell: [PROGRAMS.powershell(), ['-NoLogo', '-NoProfile', '-Command', 'Write-Host bereit']],
  pwsh: [PROGRAMS.pwsh(), ['-NoLogo', '-NoProfile', '-Command', 'Write-Host bereit']],
  bash: [PROGRAMS.bash(), ['-c', 'echo bereit']],
};
for (const [name, [file, args]] of Object.entries(progs)) {
  for (const answer of ['spiegel', 'keine']) {
    const times = [];
    for (let i = 0; i < reps; i++) {
      const s = new Session(`startzeit-${name}-${answer}-${i}`, { cols: 120, rows: 30, answer });
      s.spawn(file, args, { cwd: dirs.ws, env });
      const t0 = s.now();
      const end = Date.now() + 30000;
      while (!s.exited && Date.now() < end) await sleep(20);
      const firstText = s.events.find((e) => e.k === 'o' && e.d.includes('bereit'));
      times.push(firstText ? firstText.t - t0 : null);
      s.killTree();
      await sleep(200);
    }
    console.log(`${name} (${answer}): „bereit“ nach ${times.join(', ')} ms`);
  }
}
process.exit(0);
