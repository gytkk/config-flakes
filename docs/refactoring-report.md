# `config-flakes` 종합 코드 진단 및 리팩토링 로드맵

- **작성일**: 2026-11-30
- **현재 상태**: 전체 저장소 분석 및 사전 설계 의사결정 확정 완료 (**구현 미착수 — Phase 1부터 진행 예정**)

---

## 1. 총평 및 아키텍처 진단

`config-flakes`는 멀티 플랫폼(macOS, NixOS 데스크톱·서버, WSL, EC2 워커) 환경 구성과 코딩 에이전트 인프라(`agent-core/`), 의미론적 테마 컴파일러(`themes/`), 독립 앱 패키지 카탈로그(`packages/`)가 결합된 모노레포입니다.

### 보존해야 할 핵심 강점
- **명확한 최상위 도메인 경계**: 환경 조합(`systems/`), 재사용 모듈(`modules/`), 에이전트 공통 규칙·스킬(`agent-core/`), 의미론적 테마 파이프라인(`themes/`), 외부 바이너리·소스 패키지(`packages/`)의 역할 분리가 뚜렷합니다.
- **정교한 업스트림 패치와 격리 테스트**: `lib/agenix/`([patch.nix](../lib/agenix/patch.nix#L1-L18), [runner.py](../lib/agenix/runner.py#L1-L87))와 `lib/launchd/`([backport.nix](../lib/launchd/backport.nix#L1-L14))는 업스트림 모듈 전체를 복제하지 않고 최소 지점만 패치하며, 업스트림 변경 시 즉시 실패하는 앵커 테스트를 갖추고 있습니다.
- **운영 안정성을 고려한 서버·스킬 도구**: `pylv-sepia`의 컨테이너 하드닝·SQLite 무결성 백업([ghost.nix](../systems/hosts/pylv-sepia/ghost.nix#L15-L191))과 `themes/`의 인메모리 원자적 렌더링([generate.py](../themes/generate.py#L1398-L1412))은 완성도가 높습니다.

### 현재 누적된 4대 구조적 병목
1. **과도기 마이그레이션 잔재의 중첩**: 저장소 개명(`ws` → `nix-flakes` → `config-flakes`), 은퇴한 도구(`OMP`, `OpenClaw`, 구 `tmux` 에이전트 상태 표시), 미완료된 스킬 전환으로 동결되어 있던 레거시 렌더러가 코드·빌드·문서 전반에 남아 수정 비용을 높이고 있습니다.
2. **비결정적이고 무거운 `home-manager switch` Activation**: 활성화 단계에서 `curl | bash` 실행, 다수의 네트워크 호출, `sudo` 실행, WSL 9P 파일시스템으로의 12개 확장 전체 복사 등이 매번 수행되어 속도 저하, 오프라인 실패, `--dry-run` 오염을 유발합니다.
3. **프로필·플랫폼·빌더 경계 누수**: 사내(`devsisters`) 설정이 개인(`pylv`) 환경에 섞여 있거나, macOS 전용 경로가 Linux에 생성되고, Home Manager 조립 로직이 3곳으로 갈라져 NixOS 호스트의 standalone 평가와 실제 시스템 평가 결과가 다릅니다.
4. **검증 파이프라인 공백과 '변경 로그형' 문서 비대화**: PR 시점에 루트 Nix 포맷, 문서 링크, `agent-core/`·`themes/` 테스트를 실행하는 CI가 없으며(기존 `.github/workflows/apps-ci.yml`에도 죽은 트리거 존재), 문서는 과거 마이그레이션 내역이 계속 덧붙여져 약 3,000줄 이상으로 비대해지면서 실제 설정값과 불일치가 발생하고 있습니다.

---

## 2. 즉시 수정이 필요한 버그·보안·격리 이슈 (P0)

구조 개편에 앞서 작은 단위로 즉시 바로잡아야 할 실제 오작동 및 격리 위반 항목입니다.

> [!CAUTION]
> **P0-1. 개인 `pylv` 환경으로 유출된 Devsisters OTLP 텔레메트리 설정**
> 모든 프로필이 공유하는 `modules/claude/`의 [settings.json](../modules/claude/files/settings.json#L5-L19)에 `"CLAUDE_CODE_ENABLE_TELEMETRY": "1"`, `"OTEL_LOG_USER_PROMPTS": "1"`, 그리고 사내 Databricks 수집 주소(`https://devsisters-seusw2.cloud.databricks.com/...`)가 하드코딩되어 있습니다. 결과적으로 개인 환경(`pylv-denim`, `pylv-onyx`, `pylv-sepia`)에서 실행하는 Claude Code도 개인 프롬프트와 메트릭을 5~10초마다 사내 엔드포인트로 전송 시도합니다(동일 변수가 `systems/base/devsisters/`의 [home.nix](../systems/base/devsisters/home.nix#L22-L34)에도 중복 선언됨).
> - **조치 방향**: 공유 `modules/claude/files/settings.json`에서 OTLP 환경변수 블록을 즉시 제거하고, `modules/claude/`의 [default.nix](../modules/claude/default.nix#L75-L93)에서 `mumu` 설정과 마찬가지로 프로필 옵션(`modules.claude.telemetry` 또는 Devsisters 전용 `--settings` 오버레이)으로만 주입합니다.

### P0-2. `home-manager switch` 시 무검증 `curl | bash` 실행 제거 및 `plannotator` 패키지화
- **현상**: `modules/claude/`의 [default.nix](../modules/claude/default.nix#L110-L147)(`mkPlannotatorInstall`)가 매 switch마다 버전이나 해시 고정 없이 `curl -fsSL https://plannotator.ai/install.sh | bash`를 실행합니다. Home Manager의 `run` 헬퍼를 쓰지 않아 `--dry-run`에서도 실제 설치가 일어나며, 실패 시 로그만 남기고 성공 처리합니다. 또한 `modules/codex/`의 [hooks.json](../modules/codex/files/hooks.json#L71)도 `~/.local/bin/plannotator`를 호출하므로 `claude`를 끄고 `codex`만 켜면 훅이 깨집니다.
- **조치 방향**: `packages/apps/<app>/package.nix` 패턴으로 `plannotator`의 해시를 고정해 `packages/default.nix` 카탈로그에 편입하고, `claude` 또는 `codex` 활성 시 패키지로 설치한 뒤 `installPlannotator` activation 훅을 삭제합니다.

### P0-3. 쉘 스크립트 런타임 크래시 및 토큰 파일 권한 노출 수정
- **`sign` 스크립트 즉시 크래시**: `systems/base/devsisters/scripts/`의 [sign](../systems/base/devsisters/scripts/sign#L1-L9)은 2행에서 `set -euo pipefail`을 켠 직후 6행에서 `if [ -z "$VAULT_ADDR" ]`를 평가합니다. `VAULT_ADDR`이 설정되지 않은 상태에서는 기본값 폴백이 동작하지 않고 `unbound variable` 에러로 즉시 종료됩니다(`${VAULT_ADDR:-}`로 수정 및 `#!/bin/sh` + Bash 문법 불일치 해소 필요). 같은 디렉터리의 [login](../systems/base/devsisters/scripts/login#L1-L15)에는 `set -euo pipefail`이 빠져 있어 앞선 인증 실패 시에도 후속 명령을 계속 실행합니다.
- **`gh-auth-netrc` 토큰 평문 노출 창**: `modules/zsh/`의 [default.nix](../modules/zsh/default.nix#L158-L171)는 `~/.netrc.tmp`를 기본 `umask`(보통 `0644`)로 생성해 OAuth 토큰을 기록한 뒤 마지막에 `chmod 600`을 수행합니다. `(umask 077 && mktemp ~/.netrc.XXXXXX)` 패턴으로 교체해야 합니다.
- **`terraform` 별칭 이스케이프 누락**: `modules/terraform/`의 [default.nix](../modules/terraform/default.nix#L40-L46)에서 `cfg.runEnv` 값을 `lib.escapeShellArg` 없이 문자열 보간하고 있어 공백·특수문자 포함 시 `tf` 별칭이 깨집니다.

### P0-4. 플랫폼 경로 오작동·핀 불일치 수정 및 Jari `gemini-api-key` 배선 정합성
- **Jari 워커의 `gemini-api-key` 수신자 등록과 실제 마운트 불일치**: [secrets.nix](../secrets/secrets.nix#L55)에서는 `gemini-api-key.age`에 `jariWorkerRecipients`가 이미 등록·재암호화되어 있으나, 정작 시크릿 선언은 `modules/openai-api/`([default.nix](../modules/openai-api/default.nix#L24-L33)) 안에 묶여 있고 Jari 프로필은 `openai-api-key`가 없어 `openaiApi.enable = lib.mkForce false`([home.nix](../systems/base/jari/home.nix#L90))로 끄고 있습니다. `gemini-api-key` 선언을 `openai-api`에서 분리하면 등록된 Jari 워커에서도 OpenAI 키 노출 없이 Gemini 기반 기능(Minuet, 커밋 제안 등)을 정상 연결할 수 있습니다.
- **Linux/WSL 홈에 생성되는 macOS 경로**: `modules/k9s/`의 [default.nix](../modules/k9s/default.nix#L29)가 `screenDumpDir = "${homeDirectory}/Library/Application Support/k9s/screen-dumps"`를 무조건 설정하여 모든 Linux·NixOS·WSL 호스트에 `~/Library/...` 디렉터리를 만듭니다(`isDarwin` 분기 또는 XDG 상태 경로로 변경).
- **Neovim `flash.nvim` 핀 불일치**: Neovim 0.13 검색 상태 버그 회피를 위해 [ui.lua](../modules/vim/files/lua/plugins/ui.lua#L50)에 지정한 커밋(`7eff7f8...`)과 [lazy-lock.json](../modules/vim/files/lazy-lock.json#L5)의 커밋(`fcea7ff...`)이 달라 `+Lazy! restore` 실행 시 구버전으로 되돌아갑니다.

---

## 3. 영역별 주요 리팩토링 포인트 및 방향성

### 영역 A. 코어 Nix 평가·빌더·인벤토리 계층 (`flake.nix`, `outputs.nix`, `lib/`, `systems/`)

| 문제 지점 | 근거 파일 | 리팩토링 방향 |
| --- | --- | --- |
| **`nixpkgs` 인스턴스 중복 및 Lock 괴리** | [flake.nix](../flake.nix#L7-L11), [lsp.nix](../lib/pkgs/lsp.nix#L1-L56), [packages/flake.lock](../packages/flake.lock#L5-L10) | ① `neovim-nightly-overlay`에 `inputs.nixpkgs.follows = "nixpkgs"` 추가(`flake.lock` 내 중복 `nixpkgs` 노드 제거).<br>② 메인 `nixpkgs`와 같은 커밋인 `nixpkgs-lsp` 별도 입력의 유지 실익을 재검토해 메인 오버레이로 흡수하거나 지연 평가(`mkLazyPkgs`) 적용.<br>③ 루트 대비 ~9개월 뒤처진 `packages/flake.lock`을 동기화하고 주기적 일치 검사 추가. |
| **패키지 카탈로그 이중 평가 및 Neovim 중복 빌드** | [outputs.nix](../outputs.nix#L25), `modules/pi/` [default.nix](../modules/pi/default.nix#L206), `modules/vim/` [default.nix](../modules/vim/default.nix#L43) | ① `outputs.nix`에서 `import ./packages`를 다시 호출하지 않고 `systemPkgs`(이미 `localAppsOverlay` 적용됨)에서 카탈로그 속성만 투영.<br>② `pi-session-editor`가 기본 `pkgs.neovim`을 끌어와 nightly Neovim과 두 벌 빌드되는 문제를 `config.programs.neovim.finalPackage`(또는 오버레이 단일화)로 해결. |
| **3갈래로 파편화된 Home Manager 빌더와 Standalone 불일치** | [home-configurations.nix](../lib/home-configurations.nix#L24-L39), [nixos-configurations.nix](../lib/nixos-configurations.nix#L15-L50), `jari` [nixos.nix](../systems/base/jari/nixos.nix#L43-L57), [environments.nix](../lib/environments.nix#L7) | ① 불필요한 간접 계층([builders.nix](../lib/builders.nix#L1-L14), [lib/default.nix](../lib/default.nix#L1-L10))을 걷어내고 `lib/` 공통 헬퍼로 `extraSpecialArgs` 생성을 일원화.<br>② niri를 쓰지 않는 `pylv-sepia`에도 `hasSystemNiriConfig = true`가 주입되는 하드코딩을 `systems/inventory.nix` 호스트 메타데이터 기반으로 수정.<br>③ NixOS 호스트(`pylv-sepia`, `pylv-onyx`)의 standalone `homeConfigurations`는 유지하되, `osConfig != null` 검사 대신 `systems/inventory.nix` 메타데이터(`hostName`, `kind == "nixos"`, 시스템 관리 시크릿 경로 등)를 공통 주입해 실제 `nixos-rebuild` 결과와 동작을 일치시킴. |
| **시크릿 래퍼 삼중 복제 및 암묵적 소유권 결합** | `systems/base/` [default.nix](../systems/base/default.nix#L194-L214), [hindsight-cli.nix](../systems/base/hindsight-cli.nix#L11-L13), `openai-api` [default.nix](../modules/openai-api/default.nix#L16-L33) | `modules/openai-api/`가 `gemini-api-key`까지 암묵적으로 선언하고 `systems/base/default.nix`가 이를 역참조하며 `XDG_RUNTIME_DIR` 이스케이프 식을 3곳에 복제한 구조를 해체. `lib/agenix/`에 `mkSecretEnvWrapper` 헬퍼를 두고 `modules/<name>/` 단위로 시크릿과 래퍼(`with-openai`, `with-gemini`) 소유권을 명확히 분리. |
| **네트워크 상수·SSH 키·서버 구성 중복 및 고아 파일** | [remote-access.nix](../modules/nixos/remote-access.nix#L21), [user.nix](../modules/nixos/user.nix#L3-L7), [menu-deploy.py](../systems/hosts/pylv-sepia/menu-deploy.py#L1-L336), [astro-blog-deploy.py](../systems/hosts/pylv-sepia/astro-blog-deploy.py#L1-L336), [disk-config.nix](../systems/hosts/pylv-onyx/disk-config.nix#L1-L33) | ① 5개 파일에 흩어진 LAN IP(`192.168.0.2`, `192.168.0.10`)·Tailnet 주소와 중복 SSH 공개키를 단일 메타데이터로 통합하고 공통 모듈의 노트북 인터페이스(`wlo1`) 하드코딩을 `pylv-onyx`로 이동.<br>② 99.7% 동일한 336줄 배포 스크립트 2종을 `--project` 인자를 받는 단일 스크립트로 통합.<br>③ `pylv-onyx`의 미연결 `systems/hosts/pylv-onyx/disk-config.nix` 및 빈 `disko` import 정리, `jari` 구형 스냅샷 부트스트랩([bootstrap.sh](../systems/base/jari/bootstrap.sh#L1-L28), [worker-import.nix](../systems/base/jari/worker-import.nix#L1-L22)) 은퇴, `pylv-sepia` 서버의 불필요한 폰트·GUI·미디어 패키지 분리. |

---

### 영역 B. AI 에이전트 생태계 현대화 (`agent-core/`, `modules/{claude,codex,pi,agent-skills,agent-session-record}/`)

> [!IMPORTANT]
> **핵심 병목 해소(의사결정 확정)**: 더 이상 어떤 런타임 모듈도 설치하지 않는 레거시 `[runtimes.*]` 스킬 트리 렌더링과 동결 골든 해시가 **현재 사용 중인 로컬 스킬의 오류 수정까지 가로막고 있으므로**(`agent-core/skills/`의 [README.md](../agent-core/skills/README.md#L25-L27)가 [SKILL.md](https://github.com/gytkk/config-flakes/blob/15b99406d203d0131b3fe61185dbd5ece7e898b4/agent-core/skills/openai-decisions/SKILL.md#L22)의 잘못된 설명을 인지하고도 본문을 고치지 못한 상태), 미적용 호스트 전환을 기다리지 않고 즉시 제거합니다.

1. **`agent-core/` 레거시 스킬 렌더러 즉시 청산 및 로컬 스킬 해금**
   - [manifest.toml](../agent-core/manifest.toml#L106-L116)의 `[runtimes.*]`, `agent-core/src/agent_core/core.py`의 스킬 트리 렌더링, `agent-core/schema/golden-hashes.toml`, `agent-core/nix/runtime-golden-hashes.nix`를 **즉시 제거**하고 지침 문서용 `agent-core/schema/document-hashes.toml`로 단일화합니다.
   - 외부 소스로 이미 이관되었거나 폐기된 벤더링 디렉터리 7개(`domain-modeling`, `grilling`, `prototype`, `tdd`, `wizard`, `resolving-merge-conflicts`, `pi-agent`)와 은퇴한 `OpenClaw`·`OMP` 검증/문서 잔재를 삭제하고, 동결로 미뤄졌던 [당시 `openai-decisions` 원본](https://github.com/gytkk/config-flakes/blob/15b99406d203d0131b3fe61185dbd5ece7e898b4/agent-core/skills/openai-decisions/SKILL.md) 등 활성 로컬 스킬의 오류를 즉시 교정합니다.
   - `modules/agent-skills/`의 [default.nix](../modules/agent-skills/default.nix#L12-L23)가 `agent-core/manifest.toml`을 Nix에서 직접 파싱해 선택 규칙을 재구현하는 코드를 `agent-core` 출력 기반으로 일원화하고 `options.modules.agentSkills.enable` 옵션을 추가합니다(무인 Jari 워커 등에서 네트워크 설치 제어 가능).
   - 모든 프로젝트 저장소에 공통 로드되는 글로벌 어댑터([claude.md](../agent-core/adapters/claude.md#L73-L77), [codex.md](../agent-core/adapters/codex.md#L17-L20), [pi.md](../agent-core/adapters/pi.md#L28))에서 `config-flakes` 내부 경로 안내를 제거하여 루트 `AGENTS.md`에만 남깁니다.

2. **외부 스킬 `latest-default-branch` 정책 유지 하의 Activation 효율화 및 안전장치 보강**
   - **외부 스킬 업데이터 내실화(`latest-default-branch` 유지)**: [install-agent-skills.py](../scripts/install-agent-skills.py#L241-L288)의 자동 최신 브랜치 추적 방식은 그대로 유지하되, ① 모노레포의 무관한 커밋에 불필요한 재설치가 발생하지 않도록 대상 스킬 서브디렉터리(및 라이선스) 해시 비교 보강, ② `license_bytes()`의 네트워크 재시도 누락 보완, ③ `preflight()` 3중 호출 제거 및 `backups/install-*` 보존 개수 제한(오래된 백업 자동 정리)을 적용합니다.
   - **Claude/Codex/Pi Activation 안전장치 보강**:
     - `modules/claude/`의 [activation.nix](../modules/claude/activation.nix#L89-L173): 모든 파일 변이·CLI 호출을 Home Manager `run`으로 감싸 `--dry-run`을 준수하고, `settings.json` 심볼릭 링크를 임시 파일로 바꿀 때 `trap` 복구를 걸어 중단 시 링크 유실을 방지하며, `rg --fixed-strings` 부분 문자열 매칭을 정확한 이름 비교로 교체합니다.
     - `modules/codex/`의 [default.nix](../modules/codex/default.nix#L103-L119): 매번 `codex plugin add superpowers@openai-curated`를 호출하는 대신 `codex plugin list --json`을 1회만 조회해 미설치 플러그인만 설치합니다.
     - `modules/pi/`의 [default.nix](../modules/pi/default.nix#L20-L48): `piSettings`([default.nix](../modules/pi/default.nix#L262-L285))와 `piMcp` 사이의 DAG 순서를 명시하고, 미니파이된 번들 코드(`fetch(url2, ...)`)를 문자열 치환하는 Hindsight 토큰 주입 방식을 안전한 설정/프리로드 계층으로 개선합니다. 또한 [settings.json](../modules/pi/files/settings.json#L37)에 남은 구 `"intercom"` 도구를 `"contact_supervisor"`로 동기화하고, 각 모듈에 흩어진 1회성 레거시 마이그레이션 훅 10여 개를 호스트 확인 후 정리합니다.

3. **`modules/agent-session-record/` 모듈화 및 대용량 세션 성능 개선**
   - 1,271줄 단일 클래스 `Recorder`([agent_session_upload_worker.py](../modules/agent-session-record/files/agent_session_upload_worker.py#L101-L1253))를 역할별 모듈(`locks`, `redact`, `manifest`, `transport`, `queue`)로 분리합니다.
   - **I/O 병목 3종 제거**:
     1. [agent_session_provider.py](../modules/agent-session-record/files/agent_session_provider.py#L71-L110)의 `first_jsonl_value()`가 첫 필드 하나를 찾기 위해 수십 MB의 JSONL 전체를 메모리에 파싱하는 문제를 제너레이터 스트리밍으로 변경.
     2. Codex 세션 시작 때마다 과거 모든 `rollout-*.jsonl` 파일을 전체 파싱·SHA-256 해싱한 뒤에야 `mtime_ns`를 확인하는 역순 구조([agent_session_upload_worker.py](../modules/agent-session-record/files/agent_session_upload_worker.py#L627-L650))를 `(mtime_ns, size)` 선필터링으로 전환.
     3. 매 턴 종료 시 4번의 개별 SSH/rsync 프로세스를 순차 실행하는 업로드([agent_session_upload_worker.py](../modules/agent-session-record/files/agent_session_upload_worker.py#L888-L943))에 SSH `ControlMaster` 다중화 또는 단일 스테이징 전송을 적용.

---

### 영역 C. 데스크톱·터미널·에디터 모듈 결합도 해소 (`modules/`)

1. **복제된 런타임 스크립트의 단일화 (실제 버그 편차 해소)**
   - **Herdr 서브에이전트 워처**: `modules/claude/`([index.ts](../modules/claude/files/herdr-subagents/index.ts#L35-L174))와 `modules/codex/`([index.ts](../modules/codex/files/herdr-subagents/index.ts#L37-L197))가 약 130줄의 락·프로세스 식별·메타데이터 배치 전송 코드를 복제하면서 기능과 버그 수정이 어긋났습니다.
     - Claude 워처에는 Linux/WSL 시계 보정 시 프로세스 종료로 오판하는 문제를 막는 `/proc/<pid>/stat` 커널 틱 검증이 빠져 있습니다.
     - Codex 워처에는 Herdr 데스크톱 앱(`HC_TERMINAL_ID`) 라벨 지원이 빠져 있고, 메타데이터를 16개 단위로 잘라 서브에이전트 6개 이상일 때 3원소 묶음(triplet)이 쪼개집니다.
     - → `modules/herdr/files/` 아래 공통 워처 런타임 모듈을 추출해 양쪽 버그를 동시에 해결하고 종료 시 런타임 임시 디렉터리 정리 로직을 추가합니다.
   - **한국어 번역 보호기 및 `devils-advocate` 자산**: `modules/pi/`([translate.ts](../modules/pi/files/extensions/korean-translation/translate.ts#L24-L183))와 `modules/claude/marketplace/`([translate.ts](../modules/claude/marketplace/mods/korean-translation/hooks/translate.ts#L21-L221))에 각각 발전한 마크다운/플레이스홀더 검증 로직을 단일 TS 모듈로 합치고, 양쪽에 중복 보관되어 내용이 달라진 `devils-advocate` 루브릭·JSON 스키마도 [당시 agent-core 사본](https://github.com/gytkk/config-flakes/tree/15b99406d203d0131b3fe61185dbd5ece7e898b4/agent-core/skills/devils-advocate) 단일 원본을 참조하게 합니다.

2. **죽은 코드 제거 및 쉘·WSL 체감 성능 개선**
   - **`tmux` 구 에이전트 상태 폴링 삭제**: 모든 에이전트가 Herdr로 전환되어 `tmux-agent-status`나 `agent-run`을 호출하는 곳이 전혀 없는데도, [modules/tmux/default.nix](../modules/tmux/default.nix#L24-L36)가 3개 래퍼를 설치하고 [generate.py](../themes/generate.py#L1308-L1313)가 모든 tmux 테마에 `#(tmux-agent-window-status #{window_id})`를 심어 상태줄 갱신마다 창 개수만큼 bash를 띄우고 있습니다. 즉시 제거하고 연결되지 않은 고아 파일 [statusline.conf](../modules/tmux/files/statusline.conf#L1-L23)의 비색상 레이아웃 옵션은 `modules/tmux/files/tmux.conf`로 흡수합니다.
   - **WSL Zed 확장 복사 스킵 및 스테이징 헬퍼 통합**: `modules/zed/`의 [default.nix](../modules/zed/default.nix#L128-L140)는 설정 파일과 달리 확장 디렉터리 12개를 비교 없이 매 switch마다 느린 WSL2 `/mnt/c` 경로로 `cp -rL` 복사합니다. `extensionsDir` 스토어 경로를 마커 파일에 기록해 동일할 때 건너뛰게 하고, `modules/zed/`, `modules/windows-terminal/`, `modules/herdr-app/` 3곳에 중복된 WSL 원자적 교체·백업(`.home-manager.bak`)과 Windows 사용자 경로 구성을 공통 헬퍼로 묶습니다.
   - **Zsh 시작 지연 제거**: 매 탭마다 서브프로세스를 띄우는 `eval "$(uv generate-shell-completion zsh)"`([modules/zsh/default.nix](../modules/zsh/default.nix#L234-L237))를 Nix 빌드 시점 완결 파일 생성으로 바꾸고, 더 이상 쓰지 않는 Git `filter.codex-clean`([modules/git/default.nix](../modules/git/default.nix#L89-L92))을 삭제합니다.

3. **모듈 옵션·패키지 소유권·LSP 일관화**
   - `zed`, `lsp`만 모듈 내부에서 `default = true`를 쓰는 예외를 없애 모든 모듈이 `lib.mkEnableOption`(기본 `false`)을 쓰고 `systems/base/default.nix`가 기본 활성화를 결정하도록 통일합니다.
   - `systems/base/default.nix`에 직접 들어 있는 `pkgs.hunk`, `herdr-core` 링크 등을 각 모듈로 옮기고, 모든 에디터·에이전트에서 비활성화했는데도 설치 중인 `pyright`([modules/lsp/default.nix](../modules/lsp/default.nix#L45)) 제거 및 Neovim 포매터(`biome`, `prettier`) 패키지 소유권 명시를 정리합니다.

---

### 영역 D. 패키지 카탈로그 및 테마 파이프라인 (`packages/`, `themes/`)

1. **`packages/` 업데이터 안전성·속도 개선**
   - **공통 업데이터 라이브러리 추출**: [claude-code/update.sh](../packages/apps/claude-code/update.sh#L49-L57)와 [codex/update.sh](../packages/apps/codex/update.sh#L55-L59)의 GNU 전용 `sed -i`(macOS 로컬 실행 실패 및 중단 시 파일 반쪽 수정 위험)를 제거하고, `packages/scripts/` 아래 공통 헬퍼를 두어 임시 파일 원자적 교체 + 매치 횟수 검증 + `$GITHUB_TOKEN` 인증 헤더(3시간 주기 크론의 GitHub API 레이트리밋 방지)를 공통화합니다.
   - **불필요한 `x86_64-darwin` 아티팩트 검증 제거**: 지원 중단이 선언되었고 어느 flake도 노출하지 않는 `x86_64-darwin` 해시를 7개 앱 업데이터가 매번 다운로드·검증하는 낭비를 제거합니다.
   - **패키지 표현식 정돈**: `hindsight-cli`([package.nix](../packages/apps/hindsight-cli/package.nix#L13-L41))를 SRI 해시·플랫폼 에러 메시지·표준 install 훅으로 맞추고 업데이터를 추가하며, `packages/apps/pi/package.nix`의 1.5.0 전용 조건문(`needsSchemaFix`)을 정리합니다.

2. **`themes/` 파이프라인 정합성 및 `commonTheme` 종단 연결**
   - **`commonTheme` 누락 연결**: `modules/pi/`([default.nix](../modules/pi/default.nix#L110))가 `one-half-light.json`([default.nix](../modules/pi/default.nix#L257)) 하나만 하드코딩 설치하는 문제를 수정해 `themes/exports/pi` 전체를 연결하고 `commonTheme` 값을 기본 테마로 주입합니다. `modules/herdr/`의 [config.toml](../modules/herdr/files/config.toml#L58-L90)에 14번 복제된 One Half Light 서브에이전트 색상 규칙도 활성 테마 기반으로 생성합니다.
   - **검증기 버그 수정 및 모듈화**: 주석·빈 줄 제거 후 인덱스를 출력해 실제 YAML 줄 번호가 틀리는 [validate.py](../themes/validate.py#L64-L95) 버그를 고치고, [check_templates.py](../themes/check_templates.py#L516-L620)와 `themes/validate_overrides.py`로 이원화된 오버라이드 검증(Neovim `allowed_keys` 누락 포함)을 하나로 합칩니다. 고아 파일 [starship.toml](../modules/zsh/starship.toml#L1-L189)을 삭제하고, 1,419줄 단일 파일 [generate.py](../themes/generate.py)를 타겟별 exporter 모듈로 분할합니다.

---

### 영역 E. CI 워크플로우 정비 및 문서 다이어트 (`.github/workflows/`, 문서, `scripts/`)

1. **CI 워크플로우 결함 수정 및 경량 PR 검증 신설**
   - **죽은 트리거 및 중복 실행 제거**: [apps-ci.yml](../.github/workflows/apps-ci.yml#L21-L23)은 `Update App Versions` 완료 시 `workflow_run`으로 트리거되도록 선언해 놓고 모든 잡([evaluate](../.github/workflows/apps-ci.yml#L31), [detect-app-changes](../.github/workflows/apps-ci.yml#L59))에 `if: github.event_name != 'workflow_run'`을 걸어 하루 8번 빈 워크플로우만 생성하고 있습니다. 즉시 제거하고, [apps-update.yml](../.github/workflows/apps-update.yml#L4-L8)에서 `main` 브랜치 `packages/**` 푸시 시 업데이터가 다시 도는 중복 트리거를 제거하며 Linux 미지원 앱 가드([apps-update.yml](../.github/workflows/apps-update.yml#L63-L65))와 `packages/tests/pi-package.sh` 검증을 추가합니다.
   - **경량 저장소 검증 워크플로우 추가**: 사내 private SSH 입력 때문에 전체 flake 평가를 퍼블릭 러너에서 못 돌리더라도, ① `nixfmt --check`, ② 업그레이드된 `scripts/check-paths.py`(전체 `*.md` 및 `#anchor` 검증), ③ `agent-core/tests` 단위 테스트 및 `agent-core check`, ④ `scripts/tests` 및 `lib/{agenix,launchd}/tests` Python 테스트, ⑤ `themes/` 스키마·템플릿·export 일치 검사는 GitHub 기본 러너에서 1분 이내에 실행 가능합니다.

2. **문서 아키텍처 재정립 ('누적 일지'에서 '현재 상태 명세'로, 기존 언어 유지)**
   - **루트 `README.md` 구조 복원 및 경량화(455줄 → ~140줄)**: 현재 [README.md](../README.md#L158-L235)는 `## Codex Plugin for Claude Code` 섹션 아래에 `Codex CLI`, `Pi`, `Cloudflare CLI`, `Agent Session Record`가 잘못 중첩되어 있고, 이미 삭제된 `Scala`, `VSCode`, 구 테마 입력 등에 대한 부고와 개별 앱 단축키 설명이 혼재해 있습니다. 루트 문서는 저장소 지도, 필수 준비 사항, 환경별 적용 명령, 시크릿·워커 핵심 절차만 남기고 세부 사항은 각 모듈 문서로 위임합니다.
   - **코드-문서 불일치 일괄 교정**: Minuet 기본 모델 표기 오류([README.md](../README.md#L250)), Claude 기본 모델·effort·`ark` 마켓플레이스 설명 불일치(`modules/claude/` [README.md](../modules/claude/README.md#L23)), 삭제된 `OMP` 언급(`modules/openai-api/` [README.md](../modules/openai-api/README.md#L3-L14), `agent-core/skills/` [README.md](../agent-core/skills/README.md#L7-L53)), 깨진 앵커(`#mcp-integration`), 실제 존재하지 않는 Herdr Display-P3 테스트 언급([themes/README.md](../themes/README.md#L434))을 바로잡고 97KB까지 비대해진 `modules/pi/` [README.md](../modules/pi/README.md)의 과거 이력 서술을 덜어냅니다.

---

## 4. 단계별 실행 로드맵 (원자적 작업 단위)

리뷰와 롤백이 쉽도록 의존성 순서에 따라 **4개 Phase, 13개 원자적 작업 단위(PR/커밋 그룹)**로 구성했습니다.

```mermaid
flowchart LR
  P1["Phase 1: 안전성·격리·즉시 버그 수정 (P0)"] --> P2["Phase 2: CI 가드레일·데드코드·레거시 렌더러 정리"]
  P2 --> P3["Phase 3: Nix 코어·빌더·모듈 결합도 리팩토링"]
  P3 --> P4["Phase 4: 에이전트 모듈 고도화 및 문서 재정비"]
```

| 단계 | 작업 단위 (권장 커밋/PR 경계) | 주요 변경 대상 | 권장 검증 방법 (`AGENTS.md` 준수) |
| --- | --- | --- | --- |
| **Phase 1**<br>안전성·버그 핫픽스 | **1-A. Claude OTLP 프로필 분리** | `modules/claude/{default.nix,files/settings.json}`, `systems/base/devsisters/home.nix` | `nixfmt`, 개인/사내 `homeConfigurations`의 Claude 패키지·설정 경로 타겟 `nix eval` |
| | **1-B. `plannotator` Nix 패키지 편입** | `packages/apps/<plannotator>/`, `packages/default.nix`, `modules/{claude,codex}/` | `nix flake check ./packages --no-build`, 단일 패키지 빌드 확인 |
| | **1-C. 스크립트·플랫폼 경로·플러그인 핀 핫픽스** | `systems/base/devsisters/scripts/{sign,login}`, `modules/{zsh,terraform,k9s}/default.nix`, `modules/vim/files/lazy-lock.json` | `bash -n`, 변경 Nix 파일 `nixfmt`, 타겟 `nix eval` |
| **Phase 2**<br>가드레일 & 데드코드 정리 | **2-A. CI 워크플로우 수정 및 경량 저장소 CI 신설** | `.github/workflows/{apps-ci,apps-update}.yml` 외 신규 워크플로우, `scripts/check-paths.py` | `uv run --no-project scripts/check-paths.py`, 기존 테스트 스위트 실행 |
| | **2-B. 죽은 서브시스템 및 고아 파일 일괄 제거** | `modules/tmux/`(agent-status, `statusline.conf`), `modules/zsh/starship.toml`, `modules/git/default.nix`(`codex-clean`), `systems/hosts/pylv-onyx/disk-config.nix`, `systems/base/jari/{bootstrap.sh,worker-import.nix}` | `uv run --no-project themes/generate.py` 및 테마 유닛 테스트, 관련 호스트 타겟 `nix eval` |
| | **2-C. `agent-core` 레거시 렌더러 즉시 제거 및 로컬 스킬 해금** | `agent-core/{manifest.toml,src,skills,schema,nix}`, [당시 `openai-decisions` 원본](https://github.com/gytkk/config-flakes/blob/15b99406d203d0131b3fe61185dbd5ece7e898b4/agent-core/skills/openai-decisions/SKILL.md) | `uv run --project agent-core -m pytest agent-core/tests`, `uv run --project agent-core agent-core check` |
| **Phase 3**<br>코어 Nix & 모듈 통합 | **3-A. Flake 입력·오버레이·패키지 이중 평가 정리** | `flake.nix`, `outputs.nix`, `lib/pkgs/{default,lsp}.nix`, `packages/flake.lock`, `modules/{pi,lsp}/` | `nix flake check ./packages --no-build`, 주요 시스템 `home.packages` 목록 `nix eval` |
| | **3-B. HM 빌더 일원화(`inventory.nix` 기반 Standalone 일치화) 및 시크릿·네트워크 추출** | `lib/`, `systems/inventory.nix`, `systems/base/`, `systems/hosts/pylv-sepia/`, `modules/openai-api/`, `modules/nixos/` | `nix flake check --no-build` 및 NixOS↔Standalone HM 타겟 비교 `nix eval` |
| | **3-C. 공통 런타임 추출 (Herdr 워처, WSL 스테이징, 번역기)** | `modules/herdr/`, `modules/{claude,codex,pi}/`, `modules/{zed,windows-terminal,herdr-app}/`, `modules/zsh/`(uv completion 빌드화) | `bun test`, `scripts/tests`, WSL·Darwin 모듈 활성화 스크립트 단위 테스트 |
| | **3-D. `packages/` 업데이터 공통화 및 `themes/` 정합성 개선** | `packages/scripts/`, `packages/apps/*/update.sh`, `themes/{validate,check_templates,generate}.py`, `modules/{pi,herdr}/` | `packages/tests/*.sh`, `themes/` 전체 검증 및 유닛 테스트 |
| **Phase 4**<br>에이전트 모듈 & 문서 개편 | **4-A. 에이전트 Activation 안전장치 및 `install-agent-skills` 개선** | `modules/{agent-skills,claude,codex,pi}/`, `scripts/install-agent-skills.py`(백업 정리·재시도 보강, `latest-default-branch` 유지) | `uv run --project agent-core -m pytest scripts/tests`, 각 런타임 모듈 activation 테스트 |
| | **4-B. `agent-session-record` 모듈 분할 및 스트리밍 최적화** | `modules/agent-session-record/files/*.py` | `modules/agent-session-record/tests` pytest 스위트 |
| | **4-C. 루트·서브시스템 문서 다이어트 및 정합성 교정 (언어 현행 유지)** | `README.md`, `AGENTS.md`, `modules/*/README.md`, `packages/README.md`, `themes/README.md` | 업그레이드된 `uv run --no-project scripts/check-paths.py` (전체 마크다운 및 앵커 검사) |

---

## 5. 확정된 설계 의사결정 기록 (2026-11-30)

다른 머신 및 후속 작업 세션에서도 동일한 기준으로 구현을 이어갈 수 있도록 사전 합의된 4가지 결정을 기록합니다.

1. **`agent-core` 레거시 스킬 렌더러(`runtimes.*.skills` 및 동결 골든 해시) 정리 시점**
   - **결정**: **즉시 제거하고 로컬 스킬 수정을 해금한다.**
   - **세부 지침**: 남은 호스트(`devsisters-macstudio`, `pylv-denim`, `pylv-sepia`, `pylv-onyx`)의 switch 확인을 기다리지 않고 Phase 2(`2-C`)에서 `agent-core/manifest.toml`의 `[runtimes.*]`, `core.py`의 스킬 트리 렌더링, `golden-hashes.toml`, `runtime-golden-hashes.nix`, 외부 이관·폐기된 벤더링 스킬 7종(`domain-modeling`, `grilling`, `prototype`, `tdd`, `wizard`, `resolving-merge-conflicts`, `pi-agent`)을 제거한다. 동시에 동결 때문에 보류되었던 [당시 `openai-decisions` 원본](https://github.com/gytkk/config-flakes/blob/15b99406d203d0131b3fe61185dbd5ece7e898b4/agent-core/skills/openai-decisions/SKILL.md) 등의 오류를 바로 수정한다.

2. **외부 Git 스킬 설치 정책 (`modules/agent-skills`)**
   - **결정**: **`latest-default-branch` 정책을 그대로 유지한다.**
   - **세부 지침**: 외부 스킬 소스를 고정 커밋 SHA나 Nix `fetchFromGitHub` 파생물로 전환하지 않는다. 현행 `scripts/install-agent-skills.py` 기반의 최신 기본 브랜치 추적 구조를 유지하되, 모노레포 내 무관한 커밋으로 인한 불필요한 재설치 완화, `license_bytes()` 네트워크 재시도 보강, `backups/install-*` 보존 개수 제한, `options.modules.agentSkills.enable` 옵션 추가에 집중한다.

3. **NixOS 호스트(`pylv-sepia`, `pylv-onyx`)의 Standalone `homeConfigurations` 처리**
   - **결정**: **Standalone 출력을 유지하고 `systems/inventory.nix` 메타데이터 기반으로 실제 NixOS 활성화와 동작을 일치시킨다.**
   - **세부 지침**: `pylv-sepia`, `pylv-onyx`의 standalone `homeConfigurations`를 제거하지 않는다. 대신 `osConfig != null` 여부에 기대어 분기하던 설정(시스템 시크릿 경로 `/run/agenix/*`, 사용자 레벨 `nixGc` 비활성화, `pylv-sepia` 로컬 Hindsight 엔드포인트 `http://127.0.0.1:8888`, `/etc/codex/config.toml` 시스템 관리 플래그, `hasSystemNiriConfig` 호스트별 분기)을 `systems/inventory.nix`의 호스트 메타데이터에서 직접 파생시켜 standalone 평가 결과와 NixOS 내장 Home Manager 평가 결과가 어긋나지 않게 만든다.

4. **문서 언어 통일 여부**
   - **결정**: **이번 리팩토링에서는 문서 언어를 통일하지 않고 추후 별도로 진행한다.**
   - **세부 지침**: Phase 4(`4-C`) 문서 정비 시 각 문서가 현재 사용 중인 언어(한국어 또는 영어)를 그대로 유지한다. 언어 번역에 공수를 쓰지 않고 깨진 헤딩 계층 복원, 코드와 어긋난 설명 교정, 은퇴한 기능 부고 및 과거 마이그레이션 로그 정리에만 집중한다.

---

## 6. 다른 머신에서 이어서 작업하기 위한 핸드오프 메모

- 루트 [AGENTS.md](../AGENTS.md)의 운영 규칙을 준수하여 **작고 롤백 가능한 커밋 단위**(위 로드맵의 `1-A`, `1-B`, `1-C`...)로 진행합니다.
- 변경한 Nix 파일은 커밋 전 `nixfmt`를 실행하고, 마크다운 문서를 수정·추가할 때는 `uv run --no-project scripts/check-paths.py`와 함께 해당 문서 경로를 인자로 전달해 검증합니다.
- 워크트리에서 작업할 경우 평가와 테스트는 워크트리에서 자유롭게 수행할 수 있으나, 실제 `home-manager switch`나 `nixos-rebuild switch` 적용은 메인 체크아웃(`~/development/config-flakes`)에서 실행하거나 `systems/inventory.nix`의 `flakeDirectory` 설정을 먼저 확인합니다.
