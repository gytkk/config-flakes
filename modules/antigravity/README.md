# Antigravity

`modules/antigravity/`는 Antigravity의 전역 지침과 CLI 기본 모델 설정을 Home Manager로 관리한다. Antigravity 실행 파일 자체는 별도로 설치하며, 이 모듈은 지침 파일과 CLI 설정 동기화만 담당한다.

## 관리 대상

| 저장소 경로 | Runtime 경로 | 역할 |
| --- | --- | --- |
| `agent-core/rules/`와 `agent-core/adapters/antigravity.md` | `~/.gemini/AGENTS.md` | Agent-core가 생성한 전역 규칙과 Antigravity 전용 위임 지침 |
| `modules/antigravity/default.nix`와 `modules/antigravity/files/sync-settings.sh` | `~/.gemini/antigravity-cli/settings.json` | 기존 로컬 설정을 유지한 채 `model` 기본값만 병합 |

`~/.gemini/AGENTS.md`는 Antigravity CLI, App, IDE 확장 모두에서 전역 규칙으로 읽는다. Antigravity의 파일당 규칙 크기 제한은 24,000 bytes이므로 `agent-core` 테스트가 생성 문서 크기가 제한 이하인지 함께 검증한다.

공유 skill은 Antigravity CLI가 `~/.agents/skills`를 직접 발견한다. 해당 디렉터리는 [Agent skills module](../agent-skills/README.md)이 관리하므로 이 모듈에 별도 skill 복사본을 두지 않는다.

## 메인 모델과 subagent 위임

Home Manager activation은 `~/.gemini/antigravity-cli/settings.json`에 `"model": "Gemini 4 Carbon (High)"`를 병합한다. `agy`가 시작 시와 `/config`, `/model`, `/permissions`, `trustedWorkspaces` 변경 시 이 파일을 `0600` 권한으로 직접 다시 쓰므로, 읽기 전용 symlink 대신 writable 파일로 유지하고 기존 사용자 키는 보존한다. 이 설정은 Antigravity CLI에만 적용되며 Antigravity App GUI의 모델 선택은 별도 설정을 따른다.

[Antigravity adapter](../../agent-core/adapters/antigravity.md)는 메인 세션을 `Gemini 4 Carbon`으로 유지하면서 독립적인 탐색, 구현, 검증, 리뷰를 subagent에 적극 위임하도록 지시한다. Antigravity의 `invoke_subagent`와 `run_workflow`는 구체 모델명(`neon`) 대신 티어(`inherit`, `flash_lite`, `flash`, `pro`)만 받으므로, Carbon을 그대로 복제하는 `inherit` 대신 `flash`를 기본 위임 티어로 사용하고 단순 작업에는 `flash_lite`, 고난도 작업에는 `pro`를 선택한다. 사용자가 `/swarm`을 호출한 경우에는 `swarm(action="models")`로 확인한 `Gemini 4 Neon` 모델(`Gemini 4 Neon (High)` 등)을 worker에 명시한다.

## 적용

기존 호스트에 수동으로 만든 `~/.gemini/AGENTS.md`가 있으면 첫 전환 전에 백업하거나 `home-manager switch -b before-antigravity-agents --flake .#<environment>`처럼 백업 옵션을 사용한다. NixOS 호스트는 `sudo nixos-rebuild switch --flake .#<host>`로 적용한다. 전환 후 새 `agy` 세션을 시작하면 갱신된 지침과 기본 모델이 적용된다. `devsisters-jari` worker에서는 다른 비-Pi agent 모듈과 동일하게 이 모듈을 비활성화한다.

## 검증

```bash
bash modules/antigravity/tests/sync-settings.test.sh
uv run --project agent-core -m pytest agent-core/tests
uv run --project agent-core agent-core check
```
