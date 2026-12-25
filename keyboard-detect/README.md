# 키보드 분석기

카메라 영상에서 키보드와 손끝을 찾아, 키를 누른 순간 어느 손가락이 그 키 위에 있었는지 계산합니다. 권장 손가락인지 판정하는 일은 앱의 `front/src/features/keyboard`가 맡습니다.

## 처리 순서

1. 앱이 카메라 영상을 JPEG 프레임으로 보냅니다. 너비는 960px까지, 1초에 20장까지입니다.
2. YOLO 모델이 `` ` ``, `Backspace`, 왼쪽 `Ctrl`, 오른쪽 `Ctrl`을 찾습니다. 이 네 모서리로 원근을 계산해 `data/perfect_map.json`의 61개 키 영역을 영상에 맞춥니다. 키보드를 찾은 뒤에는 위치를 고정합니다.
3. MediaPipe Hands가 프레임마다 열 손가락의 끝을 찾습니다.
4. 키 입력이 들어오면 그 시각에 가장 가까운 프레임을 고르고, 눌린 키와 각 손끝의 거리를 앱에 돌려줍니다.

프레임은 최근 12장만 메모리에 둡니다. 영상과 키 입력을 파일로 쓰지 않습니다.

## 파일

| 경로 | 역할 |
| --- | --- |
| `src/corner_detector.py` | ONNX Runtime으로 네 모서리 키를 찾음 |
| `src/auto_map.py`, `src/keyboard_mapper.py` | 원근을 계산하고 61개 키의 위치를 정함 |
| `src/identify_key.py` | 어떤 점이 어느 키 안에 있는지 확인 |
| `keylog/service.py` | 앱과 통신하는 로컬 서버 |
| `keylog/raw_input.py` | 승인한 앱의 키 입력 |
| `keylog/finger_tracker.py` | MediaPipe Hands의 손끝 |
| `keylog/frame_buffer.py`, `keylog/analyzer.py` | 키 입력과 프레임의 시간을 맞추고 손끝의 거리를 계산 |
| `keylog/manual_mapping.py` | 사용자가 직접 맞춘 키보드 영역 |
| `packaging/` | 실행 파일을 만드는 PyInstaller 설정 |

## 앱과 통신

앱이 분석기를 실행하면 `127.0.0.1`의 빈 포트에 Socket.IO 서버를 열고 표준 출력에 `MOTI_KEYBOARD_READY <포트>`를 적습니다. 환경 변수로 받은 토큰이 맞는 연결 하나만 받습니다.

| 이벤트 | 방향 | 내용 |
| --- | --- | --- |
| `frame` | 앱 → 분석기 | 카메라 프레임 |
| `browser_key` | 앱 → 분석기 | Moti 창에서 누른 키 |
| `calibrate_keyboard` | 앱 → 분석기 | 최근 프레임에서 키보드 찾기 |
| `manual_keyboard` | 앱 → 분석기 | 직접 맞춘 키보드 영역 |
| `start_observation`, `stop_observation` | 앱 → 분석기 | 승인한 앱의 입력을 살펴보기 시작하거나 멈춤 |
| `reset_analysis` | 앱 → 분석기 | 프레임과 키보드 위치를 지움 |
| `press_result` | 분석기 → 앱 | 누른 키와 손끝 후보 |
| `observation_status`, `input_quality` | 분석기 → 앱 | 살펴보는 상태와 처리하지 못한 입력 수 |

승인한 앱 목록은 메인 프로세스가 별도의 토큰으로 `POST /api/approved-apps`를 불러 바꿉니다.

승인한 앱의 입력은 Windows Raw Input으로 읽습니다. 다른 프로그램의 입력을 가로채거나 바꾸는 후크는 쓰지 않습니다. 앞에 있는 창이 승인한 앱이 아니거나 관리자 권한으로 실행 중이면 입력을 버리고, 알려진 게임은 승인 목록에 있어도 살펴보지 않습니다.

## 카메라로 확인하기

저장소 루트에서 `setup.cmd`로 환경을 만든 뒤 `moti.cmd keyboard`를 실행하면 앱 없이 카메라 창만 열립니다. 창을 누르고 키를 누르면 인식한 손가락이 터미널에 나옵니다.

- 왼쪽 클릭은 키보드 위치를 고정하거나 풀고, 오른쪽 클릭은 고정을 풉니다.
- ESC를 누르면 끝납니다.

키보드를 찾지 못하면 터미널에 이유가 나옵니다. `missing_corners`는 네 모서리 키가 모두 보이지 않는다는 뜻이고, `low_confidence`는 조명이나 초점, 거리를 조절해야 한다는 뜻입니다.

## 모델

`models/best.onnx`는 앱이 실행하는 모델이고 `models/best.pt`는 학습 결과 원본입니다. `best.pt`를 바꾸면 ONNX로 다시 내보내고 두 모델이 같은 결과를 내는지 비교합니다. 저장소 루트의 PowerShell에서 실행합니다.

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
. .\scripts\toolchain.ps1
cd keyboard-detect
& $MotiUv run --locked --managed-python --group model python scripts/export_onnx.py
& $MotiUv run --locked --managed-python --group model python scripts/check_onnx_parity.py
```

비교에는 모델을 학습한 키보드 사진이 필요합니다. 사진은 저장소에 없습니다. Roboflow에서 YOLOv8 형식으로 내보낸 데이터셋을 `datasets/keyboard-60-detect-3`에 두면 됩니다.

모델은 Ultralytics YOLO로 학습했으므로 AGPL-3.0 라이선스를 따릅니다.
