# Works On My Machine

**Which character in a folder name breaks your build?**

[简体中文](README.zh-CN.md) · Node.js 20+ · No dependencies · MIT

Run a trusted command in fresh project copies. When a directory name breaks it, `womm` removes characters, reruns the command and looks for a short suffix that still reproduces the same error.

## Try it in a minute

Run these commands separately from the extracted directory. No installation required.

```sh
node bin/womm.mjs demo
node bin/womm.mjs demo --fixed
```

The first command deliberately exits with **1**. A toy plugin loader builds a file URL by concatenation. A hash starts a URL fragment, cutting off the path. Three directory names fail. The shortest trigger is a single character.

```text
"中文 练习 #1 (副本)🎄" -> "#"   1:ERR_MODULE_NOT_FOUND
"#1" -> "#"   1:ERR_MODULE_NOT_FOUND
"#" -> "#"   1:ERR_MODULE_NOT_FOUND
```

The second command uses `pathToFileURL` on the complete path. All 11 cases should pass.
Run `npm run report` to repeat the comparison and write an offline Chinese report to `report.html` (overwrites that file).

## Test your project

Use a small, trusted project with its dependencies already installed. Use relative script paths so the copy is exercised. Arguments after `--` go directly to the executable without a shell.

```sh
node bin/womm.mjs test --project ../my-app -- npm test
node bin/womm.mjs test --project ../my-app --case "中文" --case "#1" -- node smoke.mjs
node bin/womm.mjs test --json --timeout 60000 -- node --test test/core.test.mjs
```

The last example tests this project's own core suite. Avoid using the whole CLI suite inside a scan because recursive scans are blocked. On Windows, use `node script.js` for batch-file shims. Standard Node installations also support `npm`.

| Option | Behavior |
| --- | --- |
| `--project DIR` | Defaults to the current working directory. The default command is `npm test`. |
| `--case SUFFIX` | Replace the default suffixes. Repeat to add more. A plain `project` control always runs first. |
| `--timeout MS` | Per process, default 30000. Copy time is separate. |
| `--no-shrink` | Repeat failures without reducing names. Useful for slow builds. |
| `--json` | Print report data on stdout. Setup errors go to stderr. |

| Exit | Meaning |
| --- | --- |
| 0 | All requested cases passed |
| 1 | A failure repeated with a passing control |
| 2 | Inconclusive or setup failure. Check the control, timeout, unstable tests or arguments |

## How to interpret the result

1. Copy a snapshot into a new temporary directory for each invocation. Check a plain name before testing suffixes.
2. Repeat failures and match the exit status plus a recognized error code or diagnostic line. An empty log leaves only the exit status. The signature is heuristic and different problems can share it.
3. Remove one Unicode code point at a time, with up to 24 probes per failed case. Recheck the candidate and run the control again. A completed reduction can be locally minimal without being the shortest possible string.
4. Treat the suffix as a reproduction clue. Confirm the cause in your application. This version does not change accounts, the operating system, network, locale or permissions.

## Boundaries

- Only run trusted, repeatable commands. A copy is **not a sandbox**. Processes inherit environment variables, filesystem access and network access. Commands can still write outside the copy. Avoid deployments, background services and tests against production.
- Copies include installed dependencies. Large trees can consume substantial time and disk space. The initial snapshot skips `.git`, `.hg`, `.svn`, `.env`, `.env.*`, `.npmrc`, `.netrc`, `.aws`, `.ssh` and `.codex`. Absolute or external symlinks and special files stop setup. Windows symlinks may require extra permissions.
- The temporary root must be outside the source. Tests depending on Git state, files above the project, or paths embedded at install time may fail the control. Review diagnostics before sharing them. They can contain private values.
- Only a process exit is checked. A command producing wrong output with exit code zero needs its own assertions.

## Development

Run `npm test` for the unit and CLI tests. The GitHub Actions workflow defines a Linux, macOS and Windows matrix on Node 20, 22 and 24. To report a compatibility problem, include a minimal public example, OS, Node version, command, failing suffix and redacted output.
