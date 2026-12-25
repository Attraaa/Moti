# 개발과 배포

64비트 Windows 10이나 11에서 개발합니다. Node.js와 Python은 따로 설치하지 않아도 됩니다.

## 개발 환경

`setup.cmd`를 한 번 실행합니다. 인터넷에서 아래 도구를 저장소의 `.tools` 폴더에 받고 앱과 분석기의 의존성을 설치합니다. PC에 설치된 프로그램과 PATH는 바꾸지 않습니다. 디스크 공간은 약 4GB를 씁니다.

| 도구 | 버전 |
| --- | --- |
| Node.js | 24.22.3 |
| npm | 11.19.1 |
| Python | 3.12.14 |
| uv | 0.12.10 |

버전은 `toolchain.json`에 있습니다. Node.js와 uv는 파일의 SHA-256이 맞을 때만 설치합니다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `moti.cmd app` | 개발 모드로 앱을 실행. 화면 코드를 고치면 바로 반영 |
| `moti.cmd keyboard` | 앱 없이 키보드 분석기만 카메라로 확인 |
| `moti.cmd check` | 타입 검사, 린트, 앱과 분석기의 테스트 |
| `moti.cmd package` | 배포용 zip 만들기 |

개발 모드의 기록과 설정은 `front/data`에 쌓이므로 배포본의 기록과 섞이지 않습니다. Windows 알림이 나오도록 시작 메뉴에 `Moti (개발)` 바로가기를 만듭니다.

`npm`이나 `uv`를 직접 쓸 때는 PowerShell에서 도구의 경로를 먼저 불러옵니다. 이 설정은 연 창에만 적용됩니다.

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
. .\scripts\toolchain.ps1
```

## 테스트

`moti.cmd check`는 카메라 없이 계산, 기록, 화면을 검사합니다. 아래 검사는 따로 실행합니다.

```powershell
cd front
npm run test:layout
```

`test:layout`은 창 크기를 바꿔 가며 화면이 잘리거나 겹치지 않는지 확인합니다. PC에 설치된 Chrome이나 Edge를 사용하고, 다른 Chromium을 쓰려면 `MOTI_TEST_CHROMIUM`에 실행 파일의 경로를 넣습니다.

`npm run dev:browser`는 화면만 브라우저로 엽니다. 이때는 기록을 저장하거나 볼 수 없습니다. 이 서버에서 `/tests/eye-browser.html`과 `/tests/mediapipe-switch-browser.html`을 열면 깜빡임 분석과 모델 전환을 직접 확인할 수 있습니다.

거북목 모델이 학습할 때와 같은 값을 내는지 비교하는 테스트에는 연구 참가자의 얼굴 좌표가 필요합니다. 이 좌표는 저장소에 올리지 않으며 `front/tests/fixtures/fhp-e19-parity`에 없으면 테스트를 건너뜁니다.

카메라나 모델과 관련된 코드를 바꿨다면 실제 카메라로도 확인해야 합니다. 얼굴이나 손을 얼마나 정확하게 인식하는지는 자동으로 검사하지 않습니다.

## 의존성

- 앱의 패키지는 `front/package.json`과 `package-lock.json`이 정합니다. 설치에는 npm만 씁니다.
- 분석기의 패키지는 `keyboard-detect/pyproject.toml`과 `uv.lock`이 정합니다. `pyproject.toml`을 고친 뒤 `uv lock`을 실행합니다.
- `opencv-python`과 MediaPipe가 설치하는 `opencv-contrib-python`은 같은 폴더를 쓰므로 버전을 똑같이 맞춥니다.
- Node.js나 Python의 버전을 올릴 때는 `toolchain.json`과 함께 `front/package.json`의 `engines`나 `keyboard-detect/.python-version`도 바꿉니다.

## 점수를 바꿀 때

앱은 점수의 버전이 같은 기록끼리만 평균을 냅니다. 계산 방법을 바꾸면 버전도 올려야 새 기록이 예전 기록과 섞이지 않습니다.

| 바꾼 내용 | 버전이 있는 파일 |
| --- | --- |
| 목 점수 | `front/src/features/posture/modes/turtle.ts` |
| 좌우 균형 점수 | `front/src/features/posture/modes/balance.ts` |
| 자세가 무너진 것으로 세는 조건 | `front/src/features/posture/evaluation.ts` |
| 깜빡임을 세는 방법 | `front/src/features/eye/eyePolicy.ts` |
| 권장 손가락과 판정 | `front/src/features/keyboard/fingerPolicy.ts` |
| 손끝을 찾는 방법 | `front/src/features/keyboard/recording.ts`의 `recognitionVersion` |

점수의 뜻은 [측정 방식과 점수](measurement.md)에, 기록의 형식을 바꾸는 방법은 [기록 저장](../database/README.md)에, 키보드 모델을 바꾸는 방법은 [키보드 분석기](../keyboard-detect/README.md)에 있습니다.

## 배포

`moti.cmd package`는 아래 순서로 `front/release/Moti-<버전>-windows-x64.zip`을 만듭니다.

1. 분석기를 `moti-keyboard.exe`로 묶고, 실제로 실행해 모델을 읽는지 확인합니다.
2. 앱을 빌드합니다.
3. Electron과 앱, 분석기를 `Moti` 폴더에 모읍니다.
4. 폴더를 zip으로 압축합니다.

새 버전을 낼 때는 다음과 같이 합니다.

1. `front`에서 `npm version <버전> --no-git-tag-version`을 실행합니다.
2. `moti.cmd check`와 `moti.cmd package`를 실행합니다.
3. zip을 푼 앱으로 상체와 키보드를 측정하고 기록이 저장되는지 확인합니다.
4. GitHub Releases에 `v<버전>` 태그로 zip을 올립니다. 약 400MB라서 저장소에는 넣지 않습니다.

코드 서명을 하지 않으므로 처음 실행할 때 Windows가 "PC 보호" 창을 보여 줍니다. 앱의 메인 프로세스는 Electron과 Node.js에 들어 있는 모듈만 쓸 수 있습니다. npm 패키지를 실행 중에 불러오면 `moti.cmd package`가 멈춥니다.

## 라이선스

Moti의 코드와 모델은 [AGPL-3.0](../LICENSE)으로 공개합니다. 키보드 검출 모델을 학습한 Ultralytics YOLO가 이 라이선스를 요구합니다. Moti를 고쳐서 배포하려면 고친 소스 코드도 같은 라이선스로 공개해야 합니다.

| 함께 배포하는 것 | 라이선스 |
| --- | --- |
| MediaPipe Pose, Face Landmarker, Hands | Apache-2.0 |
| Pretendard | SIL OFL 1.1 |
| OpenCV | Apache-2.0. 함께 들어 있는 FFmpeg는 LGPL-2.1 |
| ONNX Runtime | MIT |
| Electron | MIT. Chromium의 고지는 zip의 `LICENSES.chromium.html` |

MediaPipe의 출처와 고지는 [`front/public/models/NOTICE.md`](../front/public/models/NOTICE.md)에 있습니다. `moti.cmd package`는 배포본에 들어가는 npm과 Python 패키지의 라이선스를 모아 zip의 `licenses` 폴더에 넣습니다.
