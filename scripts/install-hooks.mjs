// Points git at the hooks in .githooks/ so the pre-push check runs.
// Runs from `npm install` (the prepare script). Does nothing outside a git
// checkout, such as on a build server that installs from a tarball.
import { execFileSync } from 'node:child_process';

try {
  execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
} catch {
  // Not a git checkout, or git is missing: no hooks to install.
}
